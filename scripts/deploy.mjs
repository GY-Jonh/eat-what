#!/usr/bin/env node
// PocketBay 一键部署：构建 dist -> 上传 -> 轮询到 running。
//
// 两条通道：
// - 有 Open API token（~/.pocketbay/credentials.json 的 _api_token 或 POCKETBAY_API_TOKEN）时
//   直接调 /api/projects/{id}/deploy，全程不需要打开浏览器；
// - 没有 token（或显式 --pair）时回退配对会话：创建会话 -> 等你在网页点确认 -> 上传。
//
// 用法：
//   npm run deploy                      # 先 npm run build，再上传 dist
//   npm run deploy -- --skip-build      # 跳过构建，直接上传现有 dist
//   npm run deploy -- --name eat-what   # 指定 PocketBay 上的项目名（默认取 package.json 的 name）
//   npm run deploy -- --no-open         # 配对时只打印配对链接，不自动打开浏览器
//   npm run deploy -- --pair            # 强制走配对流程，忽略 API token
//   npm run deploy -- --project 4268    # 直接指定项目 id，省略按名字查找
//
// 设计约束（与平台协议一致）：
// - 上传对象是 dist 的**完整**内容（相对路径即站点根路径），不是增量补丁目录；
// - 凭证只读不写：token 从 ~/.pocketbay/credentials.json 或环境变量取，脚本自身不落盘任何凭证；
// - 只用 Node 标准库（node:crypto/node:zlib/内置 fetch），不新增依赖。

import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { deflateRawSync } from 'node:zlib';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const BASE_URL = (process.env.POCKETBAY_BASE_URL || 'https://pocketbay.com').replace(/\/+$/, '');
/** 与官方 CLI/MCP 共用同一个凭证文件；_device 是配对凭证，_api_token 是本脚本用的 Open API token */
const CREDENTIALS_FILE = process.env.POCKETBAY_CREDENTIALS
	? path.resolve(process.env.POCKETBAY_CREDENTIALS)
	: path.join(homedir(), '.pocketbay', 'credentials.json');

const MANIFEST_VERSION = 2;
const DIRECT_UPLOAD_LIMIT = 64 * 1024 * 1024; // 超过要走分片通道，本脚本不支持
const MAX_FILES = 100_000;
const MAX_TOTAL_BYTES = 8 * 1024 ** 3;

const USAGE = `PocketBay 一键部署

  npm run deploy [选项]

选项
  --skip-build            跳过 npm run build，直接打包现有 dist
  --no-open               配对时只打印配对链接，不自动打开浏览器
  --pair                  强制走浏览器配对，忽略 API token
  --name <项目名>           PocketBay 项目名，默认取 package.json 的 name
  --project <项目 id>       PocketBay 项目 id，省略时按项目名自动查找
  --pair-timeout <秒>      等待网页确认的最长时间，默认 600
  --deploy-timeout <秒>    等待构建上线的最长时间，默认 900
  --help                  显示本帮助

环境变量
  POCKETBAY_API_TOKEN     Open API token（优先级高于凭证文件）
  POCKETBAY_PROJECT_ID    等价于 --project
  POCKETBAY_CREDENTIALS   凭证文件路径，默认 ~/.pocketbay/credentials.json
  POCKETBAY_PROJECT_NAME  等价于 --name
  POCKETBAY_BASE_URL      平台地址，默认 https://pocketbay.com
`;

// ---------------------------------------------------------------- 参数与日志

function parseArgs(argv) {
	const args = {
		skipBuild: false,
		open: true,
		pair: false,
		name: process.env.POCKETBAY_PROJECT_NAME || '',
		projectId: process.env.POCKETBAY_PROJECT_ID || '',
		pairTimeout: 600,
		deployTimeout: 900,
		help: false,
	};
	for (let i = 0; i < argv.length; i += 1) {
		const arg = argv[i];
		if (arg === '--skip-build') args.skipBuild = true;
		else if (arg === '--no-open') args.open = false;
		else if (arg === '--pair') args.pair = true;
		else if (arg === '--help' || arg === '-h') args.help = true;
		else if (arg === '--name') args.name = requireValue(argv, (i += 1), '--name');
		else if (arg === '--project') args.projectId = requireValue(argv, (i += 1), '--project');
		else if (arg === '--pair-timeout') args.pairTimeout = toSeconds(requireValue(argv, (i += 1), '--pair-timeout'));
		else if (arg === '--deploy-timeout') args.deployTimeout = toSeconds(requireValue(argv, (i += 1), '--deploy-timeout'));
		else throw new Error(`未知参数：${arg}（--help 查看用法）`);
	}
	return args;
}

function requireValue(argv, index, flag) {
	const value = argv[index];
	if (!value || value.startsWith('--')) throw new Error(`${flag} 缺少取值`);
	return value;
}

function toSeconds(value) {
	const seconds = Number(value);
	if (!Number.isFinite(seconds) || seconds <= 0) throw new Error(`时间需要是正数秒：${value}`);
	return seconds;
}

function log(message = '') {
	console.log(message);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// ---------------------------------------------------------------- 构建与文件清单

function runBuild() {
	const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
	return new Promise((resolve, reject) => {
		const child = spawn(npm, ['run', 'build'], { cwd: ROOT, stdio: 'inherit' });
		child.on('error', reject);
		child.on('exit', (code) => {
			if (code === 0) resolve();
			else reject(new Error(`npm run build 失败（exit ${code}）`));
		});
	});
}

// 遍历 dist，产出相对 POSIX 路径的完整文件列表（站点根路径即 dist 根）
async function collectDist(root) {
	const entries = [];
	async function walk(dir) {
		const children = await readdir(dir, { withFileTypes: true });
		children.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
		for (const child of children) {
			if (child.name === '.DS_Store') continue;
			const abs = path.join(dir, child.name);
			if (child.isDirectory()) {
				await walk(abs);
				continue;
			}
			if (!child.isFile()) continue;
			const data = await readFile(abs);
			entries.push({
				name: path.relative(root, abs).split(path.sep).join('/'),
				data,
				mode: 0o644,
			});
		}
	}
	await walk(root);
	return entries;
}

function buildManifest(entries) {
	const files = {};
	const sizes = {};
	const modes = {};
	let totalBytes = 0;
	for (const entry of entries) {
		files[entry.name] = createHash('sha256').update(entry.data).digest('hex');
		sizes[entry.name] = entry.data.length;
		modes[entry.name] = entry.mode;
		totalBytes += entry.data.length;
	}
	return {
		v: MANIFEST_VERSION,
		algorithm: 'sha256',
		files,
		sizes,
		modes,
		file_count: entries.length,
		total_bytes: totalBytes,
	};
}

function diffManifests(oldManifest, newManifest) {
	const before = oldManifest.files || {};
	const after = newManifest.files;
	const beforeKeys = Object.keys(before);
	const afterKeys = Object.keys(after);
	return {
		added: afterKeys.filter((key) => !(key in before)).sort(),
		changed: afterKeys
			.filter((key) => key in before && before[key] !== after[key])
			.sort(),
		removed: beforeKeys.filter((key) => !(key in after)).sort(),
	};
}

// ---------------------------------------------------------------- ZIP（deflate，纯标准库）

const CRC_TABLE = (() => {
	const table = new Int32Array(256);
	for (let i = 0; i < 256; i += 1) {
		let value = i;
		for (let bit = 0; bit < 8; bit += 1) {
			value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
		}
		table[i] = value;
	}
	return table;
})();

function crc32(buffer) {
	let crc = -1;
	for (let i = 0; i < buffer.length; i += 1) {
		crc = CRC_TABLE[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8);
	}
	return (crc ^ -1) >>> 0;
}

function dosDateTime(date = new Date()) {
	const time = ((date.getHours() & 0x1f) << 11) | ((date.getMinutes() & 0x3f) << 5) | (date.getSeconds() >> 1);
	const day = (((date.getFullYear() - 1980) & 0x7f) << 9) | (((date.getMonth() + 1) & 0xf) << 5) | (date.getDate() & 0x1f);
	return { time, day };
}

// entries: [{ name, data }]，name 为 POSIX 相对路径
function zipArchive(entries) {
	const { time, day } = dosDateTime();
	const locals = [];
	const centrals = [];
	let offset = 0;

	for (const entry of entries) {
		const nameBytes = Buffer.from(entry.name, 'utf8');
		const raw = entry.data;
		const crc = crc32(raw);
		const deflated = deflateRawSync(raw, { level: 9 });
		const useDeflate = deflated.length < raw.length;
		const payload = useDeflate ? deflated : raw;
		const method = useDeflate ? 8 : 0;

		const local = Buffer.alloc(30);
		local.writeUInt32LE(0x04034b50, 0);
		local.writeUInt16LE(20, 4); // version needed
		local.writeUInt16LE(0x0800, 6); // UTF-8 文件名
		local.writeUInt16LE(method, 8);
		local.writeUInt16LE(time, 10);
		local.writeUInt16LE(day, 12);
		local.writeUInt32LE(crc, 14);
		local.writeUInt32LE(payload.length, 18);
		local.writeUInt32LE(raw.length, 22);
		local.writeUInt16LE(nameBytes.length, 26);
		local.writeUInt16LE(0, 28);

		locals.push(local, nameBytes, payload);

		const central = Buffer.alloc(46);
		central.writeUInt32LE(0x02014b50, 0);
		central.writeUInt16LE(0x0314, 4); // made by: Unix 3.0
		central.writeUInt16LE(20, 6);
		central.writeUInt16LE(0x0800, 8);
		central.writeUInt16LE(method, 10);
		central.writeUInt16LE(time, 12);
		central.writeUInt16LE(day, 14);
		central.writeUInt32LE(crc, 16);
		central.writeUInt32LE(payload.length, 20);
		central.writeUInt32LE(raw.length, 24);
		central.writeUInt16LE(nameBytes.length, 28);
		central.writeUInt16LE(0, 30); // extra
		central.writeUInt16LE(0, 32); // comment
		central.writeUInt16LE(0, 34); // disk
		central.writeUInt16LE(0, 36); // internal attrs
		central.writeUInt32LE(((0o100000 | (entry.mode || 0o644)) << 16) >>> 0, 38); // 普通文件 + 权限
		central.writeUInt32LE(offset, 42);

		centrals.push(central, nameBytes);
		offset += local.length + nameBytes.length + payload.length;
	}

	const centralBuffer = Buffer.concat(centrals);
	const end = Buffer.alloc(22);
	end.writeUInt32LE(0x06054b50, 0);
	end.writeUInt16LE(0, 4);
	end.writeUInt16LE(0, 6);
	end.writeUInt16LE(entries.length, 8);
	end.writeUInt16LE(entries.length, 10);
	end.writeUInt32LE(centralBuffer.length, 12);
	end.writeUInt32LE(offset, 16);
	end.writeUInt16LE(0, 20);

	return Buffer.concat([...locals, centralBuffer, end]);
}

// ---------------------------------------------------------------- HTTP

async function api(pathname, { method = 'GET', secret, body, formData, retries = 2 } = {}) {
	const headers = {};
	if (secret) headers.Authorization = `Bearer ${secret}`;
	if (body !== undefined) headers['Content-Type'] = 'application/json';

	let lastError;
	for (let attempt = 0; attempt <= retries; attempt += 1) {
		let response;
		try {
			response = await fetch(`${BASE_URL}${pathname}`, {
				method,
				headers,
				body: formData ?? (body === undefined ? undefined : JSON.stringify(body)),
			});
		} catch (error) {
			lastError = error;
			if (attempt === retries) break;
			await sleep(2000 * (attempt + 1));
			continue;
		}

		const text = await response.text();
		let data = null;
		try {
			data = text ? JSON.parse(text) : null;
		} catch {
			data = { detail: text };
		}

		if (response.ok) return data;
		if (response.status === 429 && attempt < retries) {
			const retryAfter = Number(response.headers.get('retry-after')) || 5;
			await sleep(retryAfter * 1000);
			lastError = new Error(`429 限流：${JSON.stringify(data)}`);
			continue;
		}
		if (response.status >= 500 && attempt < retries) {
			await sleep(3000 * (attempt + 1));
			lastError = new Error(`${response.status}：${JSON.stringify(data)}`);
			continue;
		}
		throw new HttpError(response.status, data);
	}
	throw lastError;
}

class HttpError extends Error {
	constructor(status, payload) {
		const detail = payload && typeof payload === 'object' ? payload.detail : payload;
		super(`${status} ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`);
		this.status = status;
		this.payload = payload;
	}
}

// ---------------------------------------------------------------- 配对

async function createSession(name) {
	return api('/api/deploy/sessions', {
		method: 'POST',
		body: {
			suggested_name: name,
			agent_label: 'PocketBay deploy script',
			client_ide: 'other',
			client_ide_other: 'Qoder',
			client_llm: 'other',
			client_llm_other: 'Qoder',
			config_files: [],
			product_candidates: [],
			database_facts: { kind: 'none', engine: '', evidence: [] },
		},
	});
}

function openBrowser(url) {
	const command =
		process.platform === 'darwin'
			? ['open', [url]]
			: process.platform === 'win32'
				? ['cmd', ['/c', 'start', '""', url]]
				: ['xdg-open', [url]];
	try {
		const child = spawn(command[0], command[1], { stdio: 'ignore', detached: true });
		child.on('error', () => {});
		child.unref();
	} catch {
		// 打不开浏览器不影响部署，链接已经在终端里了
	}
}

async function waitForAuthorization(secret, pairingUrl, deadline) {
	let printedHint = false;
	while (Date.now() < deadline) {
		const data = await api('/api/deploy/sessions/wait?timeout=20', { secret });
		const status = data.status;
		if (status === 'authorized') {
			if (data.action_required === 'wait_for_interaction' || data.pending_interactions?.length) {
				log(`配对页还有待确认的选项，请继续在网页完成：${pairingUrl}`);
				printedHint = true;
				continue;
			}
			return data;
		}
		if (status === 'waiting') continue; // 只是本轮长等窗口到期，用户还没点
		if (status === 'pending') {
			if (!printedHint) {
				log(`配对页有待确认的选项，请继续在网页完成：${pairingUrl}`);
				printedHint = true;
			}
			continue;
		}
		if (status === 'denied') throw new Error('配对被拒绝，本次部署取消');
		if (status === 'expired') throw new Error('配对码已过期，请重新运行 npm run deploy');
	}
	throw new Error('等待配对授权超时，请重新运行 npm run deploy');
}

// ---------------------------------------------------------------- Open API 通道（免配对）

/** 只读凭证：环境变量优先，其次 ~/.pocketbay/credentials.json 的 _api_token */
async function readApiToken() {
	if (process.env.POCKETBAY_API_TOKEN) return process.env.POCKETBAY_API_TOKEN.trim();
	let raw;
	try {
		raw = await readFile(CREDENTIALS_FILE, 'utf8');
	} catch {
		return '';
	}
	let data;
	try {
		data = JSON.parse(raw);
	} catch {
		return '';
	}
	// 官方凭证文件按平台地址分桶；_api_token 是本脚本用的 Open API token（string 或 { token }）
	const bucket = data?.[BASE_URL] ?? data?.['https://pocketbay.com'];
	const entry = bucket?._api_token;
	const token = typeof entry === 'string' ? entry : entry?.token;
	return typeof token === 'string' ? token.trim() : '';
}

async function resolveProjectId(token, projectId, name) {
	if (projectId) return String(projectId);
	let data;
	try {
		data = await api('/api/projects', { secret: token });
	} catch (error) {
		if (error instanceof HttpError && (error.status === 401 || error.status === 403)) {
			throw new Error('API token 无效或已过期，请到 PocketBay 控制台重新生成后更新凭证文件');
		}
		throw error;
	}
	const list = Array.isArray(data) ? data : (data?.projects ?? data?.items ?? []);
	const wanted = name.toLowerCase();
	const match = list.find((project) =>
		[project?.name, project?.slug, project?.project_name].some(
			(value) => typeof value === 'string' && value.toLowerCase() === wanted,
		),
	);
	if (!match) throw new Error(`账号下没有找到项目「${name}」，可用 --project <id> 指定`);
	const id = match.id ?? match.project_id;
	if (id == null) throw new Error('项目列表里没有 id 字段，可用 --project <id> 指定');
	return String(id);
}

function checkArchiveSize(archive) {
	if (archive.length > DIRECT_UPLOAD_LIMIT) {
		throw new Error(
			`打包结果 ${(archive.length / 1024 / 1024).toFixed(1)} MB 超过单次直传上限，本脚本未实现分片上传，请清理 dist 中的大文件后重试`,
		);
	}
}

async function waitForApiDeployment(token, projectId, deadline) {
	let lastSignature = '';
	let idlePolls = 0;
	while (Date.now() < deadline) {
		let data = null;
		try {
			data = await api(`/api/projects/${projectId}/deploy/status`, { secret: token });
		} catch (error) {
			// 没有进行中的部署时，接口可能直接 404/204
			if (!(error instanceof HttpError) || (error.status !== 404 && error.status !== 204)) throw error;
		}

		if (!data || Object.keys(data).length === 0) {
			// 已经没有部署在跑：用应用详情兜底确认是否已经上线
			idlePolls += 1;
			const detail = await api(`/api/projects/${projectId}`, { secret: token }).catch(() => null);
			const status = detail?.project_status ?? detail?.status;
			if (status === 'running') return { ok: true, data: detail ?? {} };
			if (idlePolls >= 3) return { ok: false, data: detail ?? {} };
			await sleep(4000);
			continue;
		}

		idlePolls = 0;
		const deployment = data.deployment || {};
		if (data.platform_retrying?.message) log(`平台重试中：${data.platform_retrying.message}`);

		const signature = JSON.stringify([data.next_action, data.project_status, deployment.status, deployment.failure_stage]);
		if (signature !== lastSignature) {
			const stage = deployment.failure_stage ? ` / ${deployment.failure_stage}` : '';
			log(`  部署状态：${data.project_status ?? deployment.status ?? 'unknown'}${stage}（${data.next_action ?? '-'}）`);
			lastSignature = signature;
		}

		const failed = data.is_failed === true || data.next_action === 'fix_and_redeploy';
		if (failed) return { ok: false, data };
		if (data.next_action === 'done' && data.project_status === 'running') return { ok: true, data };
		if (data.next_action === 'wait_for_config_upload' || data.next_action === 'wait_for_database') {
			return { ok: false, data };
		}

		await sleep(4000);
	}
	throw new Error('等待部署结果超时；可到控制台查看本次构建日志');
}

// ---------------------------------------------------------------- 清单规划与上传

async function fetchBaseline(secret) {
	try {
		return await api('/api/deploy/sessions/source-baseline', { secret });
	} catch (error) {
		if (error instanceof HttpError && error.status === 404) return null; // 旧平台没有基线接口
		throw error;
	}
}

function planUpload(entries, manifest, baseline) {
	const plan = {
		mode: 'full',
		baseRevision: baseline?.base_revision ?? null,
		baseDeploymentId: null,
		diff: null,
		deletedPaths: [],
	};

	if (!baseline || baseline.protocol_version !== 1) return plan;

	const limits = baseline.limits || {};
	const maxFiles = Math.min(limits.max_files ?? MAX_FILES, MAX_FILES);
	const maxTotalBytes = Math.min(limits.max_total_bytes ?? MAX_TOTAL_BYTES, MAX_TOTAL_BYTES);
	if (manifest.file_count > maxFiles) throw new Error(`文件数超过平台限制（${manifest.file_count} > ${maxFiles}）`);
	if (manifest.total_bytes > maxTotalBytes) throw new Error('打包体积超过平台限制');

	if (!baseline.incremental_supported || !baseline.manifest) return plan;

	const thresholds = baseline.thresholds || {};
	const largest = entries.reduce((max, entry) => Math.max(max, entry.data.length), 0);
	const large = manifest.total_bytes >= (thresholds.total_bytes ?? 50 * 1024 ** 2) || largest >= (thresholds.large_file_bytes ?? 16 * 1024 ** 2);
	if (!large) return plan;

	const diff = diffManifests(baseline.manifest, manifest);
	plan.diff = diff;
	const changedPaths = [...diff.added, ...diff.changed];
	const changedBytes = changedPaths.reduce((sum, key) => sum + (manifest.sizes[key] || 0), 0);
	if (changedBytes >= manifest.total_bytes) return plan;

	plan.mode = 'delta';
	plan.baseDeploymentId = baseline.base_deployment_id ?? null;
	plan.deletedPaths = diff.removed;
	plan.changedPaths = changedPaths;
	return plan;
}

async function waitForDeployment(secret, deadline) {
	let lastSignature = '';
	while (Date.now() < deadline) {
		const data = await api('/api/deploy/sessions/status', { secret });
		const deployment = data.deployment || {};

		if (data.platform_retrying?.message) log(`平台重试中：${data.platform_retrying.message}`);
		if (data.waiting_for_choice) {
			log(`这次上传里识别出多个产品，请在配对页选择要发布哪一个：${data.waiting_for_choice.pairing_url ?? ''}`.trim());
		}

		const signature = JSON.stringify([data.next_action, data.project_status, deployment.status, deployment.failure_stage]);
		if (signature !== lastSignature) {
			const stage = deployment.failure_stage ? ` / ${deployment.failure_stage}` : '';
			log(`  部署状态：${data.project_status ?? 'unknown'}${stage}（${data.next_action ?? '-'}）`);
			lastSignature = signature;
		}

		const failed = data.is_failed === true || data.next_action === 'fix_and_redeploy';
		if (failed) return { ok: false, data };
		if (data.next_action === 'done' && data.project_status === 'running') return { ok: true, data };
		if (data.next_action === 'wait_for_config_upload' || data.next_action === 'wait_for_database') {
			return { ok: false, data };
		}

		await sleep(4000);
	}
	throw new Error('等待部署结果超时；可到控制台查看本次构建日志');
}

function reportFailure(data) {
	log('');
	log('部署失败');
	const deployment = data.deployment || {};
	if (deployment.failure_stage) log(`  失败阶段：${deployment.failure_stage}`);
	if (data.error_category) log(`  错误分类：${data.error_category}`);
	if (data.repair_hint) log(`  修复建议：${data.repair_hint}`);
	if (data.guidance?.next_step) log(`  下一步：${data.guidance.next_step}`);
	const logs = data.build_logs_tail || data.runtime_logs_tail;
	if (logs) {
		log('');
		log('日志尾部：');
		log(
			logs
				.split('\n')
				.filter(Boolean)
				.slice(-20)
				.join('\n'),
		);
	}
	if (data.console_url) log(`\n控制台：${data.console_url}`);
}

// ---------------------------------------------------------------- 主流程

async function main() {
	const args = parseArgs(process.argv.slice(2));
	if (args.help) {
		log(USAGE);
		return;
	}

	const pkg = JSON.parse(await readFile(path.join(ROOT, 'package.json'), 'utf8'));
	const name = args.name || pkg.name || 'eat-what';

	if (!args.skipBuild) {
		log('[1/5] 构建 dist（npm run build）');
		await runBuild();
	} else {
		log('[1/5] 跳过构建，使用现有 dist');
	}

	log('[2/5] 收集 dist 文件并计算清单');
	const entries = await collectDist(DIST);
	if (!entries.some((entry) => entry.name === 'index.html')) {
		throw new Error('dist/index.html 不存在，请先执行 npm run build');
	}
	const manifest = buildManifest(entries);
	log(`      ${manifest.file_count} 个文件，${(manifest.total_bytes / 1024).toFixed(1)} KB`);

	const token = args.pair ? '' : await readApiToken();

	log('[3/5] 选择上传通道');
	let projectId = '';
	let secret = '';
	if (token) {
		log(`      使用 API token 直传，不需要浏览器确认`);
		projectId = await resolveProjectId(token, args.projectId, name);
		log(`      项目 id：${projectId}`);
	} else {
		log(`      未找到 API token（${CREDENTIALS_FILE}），回退浏览器配对`);
		const session = await createSession(name);
		secret = session.device_secret;
		const pairingUrl = session.pairing_url;
		log('');
		log(`配对链接（请在浏览器确认项目与部署方式）：`);
		log(pairingUrl);
		log('');
		if (args.open) openBrowser(pairingUrl);
		log('等待你在网页点击确认，完成后脚本会自动继续…');

		await waitForAuthorization(secret, pairingUrl, Date.now() + args.pairTimeout * 1000);
		log('      已授权');
	}

	log('[4/5] 打包并上传');
	const deadline = Date.now() + args.deployTimeout * 1000;
	let result;

	if (token) {
		// Open API 通道：整包上传，平台包揽构建与上线
		const archive = zipArchive(entries);
		checkArchiveSize(archive);

		const formData = new FormData();
		formData.append('file', new Blob([archive], { type: 'application/zip' }), `${name}-dist.zip`);
		await api(`/api/projects/${projectId}/deploy`, { method: 'POST', secret: token, formData });
		log(`      完整上传 ${(archive.length / 1024).toFixed(1)} KB`);

		log('[5/5] 等待构建上线');
		result = await waitForApiDeployment(token, projectId, deadline);
	} else {
		const baseline = await fetchBaseline(secret);
		const plan = planUpload(entries, manifest, baseline);
		const uploadEntries =
			plan.mode === 'delta' ? entries.filter((entry) => plan.changedPaths.includes(entry.name)) : entries;
		const archive = zipArchive(uploadEntries);
		checkArchiveSize(archive);

		const formData = new FormData();
		formData.append('file', new Blob([archive], { type: 'application/zip' }), `${name}-dist.zip`);
		formData.append('mode', plan.mode);
		if (plan.baseRevision) formData.append('base_revision', plan.baseRevision);
		formData.append(
			'manifest_json',
			new Blob([JSON.stringify(manifest)], { type: 'application/json' }),
			'manifest_json.json',
		);
		if (plan.mode === 'delta') {
			if (plan.baseDeploymentId != null) formData.append('base_deployment_id', String(plan.baseDeploymentId));
			formData.append('deleted_paths_json', JSON.stringify(plan.deletedPaths));
			log(
				`      增量更新：新增 ${plan.diff.added.length} / 修改 ${plan.diff.changed.length} / 删除 ${plan.diff.removed.length}`,
			);
		} else {
			log(`      完整上传 ${(archive.length / 1024).toFixed(1)} KB`);
		}
		await api('/api/deploy/sessions/upload', { method: 'POST', secret, formData });

		log('[5/5] 等待构建上线');
		result = await waitForDeployment(secret, deadline);
	}

	if (!result.ok) {
		reportFailure(result.data);
		process.exitCode = 1;
		return;
	}

	const successMessage = result.data.success_message;
	log('');
	log(
		(typeof successMessage === 'object' ? successMessage?.['zh-CN'] ?? successMessage?.en : successMessage) ||
			`部署成功：${result.data.url ?? result.data.primary_url ?? result.data.app_url ?? `项目 ${projectId || name}`}`,
	);
}

// 纯函数单独导出，便于本地校验打包与清单逻辑（不影响 CLI 使用）
export { buildManifest, collectDist, diffManifests, planUpload, zipArchive };

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
	main().catch((error) => {
		log('');
		log(`部署中止：${error.message}`);
		process.exitCode = 1;
	});
}
