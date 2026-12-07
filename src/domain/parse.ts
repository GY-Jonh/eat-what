/**
 * 批量输入解析。
 *
 * 用户习惯直接粘贴一串菜名（"肠粉，鸡蛋，牛奶"），
 * 中英文逗号都要认，顺手把顿号、分号、换行、制表符也当分隔符，
 * 这样从聊天记录 / 备忘录 / Excel 里复制过来都能直接用。
 */
const SEPARATORS = /[,，、;；\n\r\t]+/;

export function splitFoodInput(raw: string): string[] {
  return raw
    .split(SEPARATORS)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
}
