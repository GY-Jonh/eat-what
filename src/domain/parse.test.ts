import { describe, expect, it } from 'vitest';
import { splitFoodInput } from './parse';

describe('splitFoodInput', () => {
  it('中英文逗号都能切分', () => {
    expect(splitFoodInput('肠粉，鸡蛋，牛奶')).toEqual(['肠粉', '鸡蛋', '牛奶']);
    expect(splitFoodInput('肠粉,鸡蛋,牛奶')).toEqual(['肠粉', '鸡蛋', '牛奶']);
    expect(splitFoodInput('肠粉，鸡蛋,牛奶')).toEqual(['肠粉', '鸡蛋', '牛奶']);
  });

  it('顿号 / 分号 / 换行 / 制表符也当分隔符', () => {
    expect(splitFoodInput('肠粉、鸡蛋；牛奶')).toEqual(['肠粉', '鸡蛋', '牛奶']);
    expect(splitFoodInput('肠粉\n鸡蛋\n牛奶')).toEqual(['肠粉', '鸡蛋', '牛奶']);
    expect(splitFoodInput('肠粉\t鸡蛋;牛奶')).toEqual(['肠粉', '鸡蛋', '牛奶']);
  });

  it('去掉每项首尾空白，忽略空项', () => {
    expect(splitFoodInput('  肠粉 ,  鸡蛋  ，， 牛奶 ')).toEqual(['肠粉', '鸡蛋', '牛奶']);
  });

  it('连续分隔符不会产出空字符串', () => {
    expect(splitFoodInput('肠粉,,,,鸡蛋')).toEqual(['肠粉', '鸡蛋']);
  });

  it('纯分隔符 / 空串 / 全空白都没有结果', () => {
    expect(splitFoodInput('，,、;；')).toEqual([]);
    expect(splitFoodInput('')).toEqual([]);
    expect(splitFoodInput('   ')).toEqual([]);
  });

  it('不切分名字内部的空格和英文单词', () => {
    expect(splitFoodInput('kung pao chicken, 鱼香肉丝')).toEqual([
      'kung pao chicken',
      '鱼香肉丝',
    ]);
  });
});
