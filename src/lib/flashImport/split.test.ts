import { describe, expect, it } from 'vitest';
import quizletComma from './fixtures/quizlet-comma.txt?raw';
import { detectFaceSep, normalizeFace, splitCards, unclosedQuoteLine } from './split';

const tab = { face: 'tab', card: 'newline', swap: false } as const;
const fb = (cards: { front: string; back: string }[]) => cards.map((c) => [c.front, c.back]);

describe('splitCards', () => {
  it('tab: two cells', () => {
    expect(splitCards('猫\tねこ', tab)).toMatchObject([{ front: '猫', back: 'ねこ', line: 1, source: '猫\tねこ' }]);
  });
  it('tab: extra cells join with newline', () => {
    expect(splitCards('猫\tねこ\tcon mèo', tab)[0]?.back).toBe('ねこ\ncon mèo');
  });
  it('tab: quoted multi-line cell', () => {
    expect(fb(splitCards('"a"\t"b\nc"', tab))).toEqual([['a', 'b\nc']]);
  });
  it('tab: doubled quote', () => {
    expect(fb(splitCards('"x""y"\tz', tab))).toEqual([['x"y', 'z']]);
  });
  it('comma: rest kept verbatim', () => {
    expect(fb(splitCards('食べる,ăn, uống', { ...tab, face: 'comma' }))).toEqual([['食べる', 'ăn, uống']]);
  });
  it('comma: quoted first cell', () => {
    expect(fb(splitCards('"a,b",c', { ...tab, face: 'comma' }))).toEqual([['a,b', 'c']]);
  });
  it('dash splits at first " - "', () => {
    expect(fb(splitCards('犬 - con chó - vật nuôi', { ...tab, face: 'dash' }))).toEqual([['犬', 'con chó - vật nuôi']]);
  });
  it('custom face separator is literal, first occurrence', () => {
    expect(fb(splitCards('水=nước=x', { ...tab, face: { custom: '=' } }))).toEqual([['水', 'nước=x']]);
  });
  it('semicolon and custom card separators', () => {
    expect(fb(splitCards('a\tb;c\td', { ...tab, card: 'semicolon' }))).toEqual([['a', 'b'], ['c', 'd']]);
    expect(fb(splitCards('a\tb||c\td', { ...tab, card: { custom: '||' } }))).toEqual([['a', 'b'], ['c', 'd']]);
  });
  it('custom card separator "\\n" is the two literal characters', () => {
    expect(fb(splitCards('a\tb\\nc\td', { ...tab, card: { custom: '\\n' } }))).toEqual([['a', 'b'], ['c', 'd']]);
    expect(splitCards('a\tb\nc\td', { ...tab, card: { custom: '\\n' } })).toHaveLength(1);
  });
  it('quotes protect the card separator', () => {
    expect(fb(splitCards('"a;b"\tc;d\te', { ...tab, card: 'semicolon' }))).toEqual([['a;b', 'c'], ['d', 'e']]);
  });
  it('skips blank lines, strips BOM, handles CRLF', () => {
    const lf = splitCards('a\tb\n\n\nc\td', tab);
    expect(splitCards('﻿a\tb\r\n\r\n\r\nc\td', tab)).toEqual(lf);
    expect(fb(lf)).toEqual([['a', 'b'], ['c', 'd']]);
  });
  it('no separator gives empty back', () => {
    expect(fb(splitCards('猫', tab))).toEqual([['猫', '']]);
  });
  it('swap exchanges faces', () => {
    expect(fb(splitCards('猫\tねこ', { ...tab, swap: true }))).toEqual([['ねこ', '猫']]);
  });
  it('NFD equals NFC', () => {
    const nfd = 'ăn'.normalize('NFD');
    expect(nfd).not.toBe('ăn');
    expect(splitCards(`${nfd}\tx`, tab)[0]?.front).toBe('ăn');
    expect(normalizeFace(` ${nfd}\r\n `)).toBe('ăn');
  });
  it('line numbers count blank lines and quoted multi-line cells', () => {
    const rows = splitCards('a\tb\n\n"c\nd"\te\nf\tg', tab);
    expect(rows.map((r) => r.line)).toEqual([1, 3, 5]);
    expect(rows[1]?.source).toBe('"c\nd"\te');
  });
  it('line numbers with a custom separator point at the first visible character', () => {
    const rows = splitCards('a\tb;\nc\td', { ...tab, card: 'semicolon' });
    expect(rows.map((r) => r.line)).toEqual([1, 2]);
  });
  it('unclosed quote swallows the rest as one card', () => {
    expect(splitCards('"a\tb\nc\td', tab)).toHaveLength(1);
  });
  it('empty custom card separator yields one card', () => {
    expect(splitCards('a\tb\nc\td', { ...tab, card: { custom: '' } })).toHaveLength(1);
  });
});

describe('detectFaceSep', () => {
  it('detects tab, dash, comma', () => {
    expect(detectFaceSep('a\tb\nc\td')).toBe('tab');
    expect(detectFaceSep('a - b\nc - d')).toBe('dash');
    expect(detectFaceSep('a,b\nc,d')).toBe('comma');
  });
  it('prefers tab over comma when both present', () => {
    expect(detectFaceSep('a\tb, c\nd\te, f')).toBe('tab');
  });
  it('needs 80% agreement, else tab', () => {
    expect(detectFaceSep('a,b\nc,d\ne\nf\ng')).toBe('tab');
    expect(detectFaceSep('a,b\nc,d\ne,f\ng,h\ni')).toBe('comma');
  });
  it('never detects semicolon', () => {
    expect(detectFaceSep('a;b\nc;d')).toBe('tab');
  });
  it('ignores blank lines and BOM', () => {
    expect(detectFaceSep('﻿a,b\n\n\nc,d\n')).toBe('comma');
    expect(detectFaceSep('')).toBe('tab');
  });
});

describe('unclosedQuoteLine', () => {
  it('finds the card an unclosed quote ran on', () => {
    const text = '猫\tねこ\n"犬\tいぬ\n鳥\tとり\n魚\tさかな';
    const cards = splitCards(text, tab);
    expect(cards).toHaveLength(2);
    expect(unclosedQuoteLine(cards, 'tab')).toBe(2);
  });
  it('a closed multi-line cell and doubled quotes are fine', () => {
    expect(unclosedQuoteLine(splitCards('"a"\t"b\nc"\n"x""y"\tz', tab), 'tab')).toBeUndefined();
  });
  it('only Tab and comma faces read quotes', () => {
    expect(unclosedQuoteLine(splitCards('"a - b\nc - d', { ...tab, face: 'dash' }), 'dash')).toBeUndefined();
  });

  describe('spreadsheet quoting', () => {
    const comma = { ...tab, face: 'comma' } as const;
    it('comma: a quoted back loses its quotes and may hold the separator', () => {
      expect(fb(splitCards('学生,"học sinh, sinh viên"', comma))).toEqual([['学生', 'học sinh, sinh viên']]);
    });
    it('comma: doubled quotes in a quoted back', () => {
      expect(fb(splitCards('猫,"con ""mèo"""', comma))).toEqual([['猫', 'con "mèo"']]);
    });
    it('comma: a quoted back may span lines, with LF or CRLF', () => {
      expect(fb(splitCards('学生,"dòng 1\ndòng 2"\n犬,chó', comma))).toEqual([['学生', 'dòng 1\ndòng 2'], ['犬', 'chó']]);
      expect(fb(splitCards('学生,"dòng 1\r\ndòng 2"\r\n犬,chó', comma))).toEqual([['学生', 'dòng 1\ndòng 2'], ['犬', 'chó']]);
    });
    it('comma: a back with text after a quote stays verbatim', () => {
      expect(fb(splitCards('a,"b" c, d', comma))).toEqual([['a', '"b" c, d']]);
    });
    it('tab: a quote inside an unquoted cell is kept', () => {
      expect(fb(splitCards('食べる\t"to eat" (polite)', tab))).toEqual([['食べる', '"to eat" (polite)']]);
    });
    it('tab: a fully quoted cell is still unquoted, CRLF inside included', () => {
      expect(fb(splitCards('食べる\t"to\r\neat"\n飲む\t"to drink"', tab))).toEqual([['食べる', 'to\neat'], ['飲む', 'to drink']]);
    });
    it('tab: trailing tab and empty middle cell', () => {
      expect(fb(splitCards('a\t', tab))).toEqual([['a', '']]);
      expect(fb(splitCards('a\t\tc', tab))).toEqual([['a', 'c']]);
    });
    it('semicolon: a quote after a newline opens a quoted cell', () => {
      expect(fb(splitCards('a\tb;\n"c;d"\te', { ...tab, card: 'semicolon' }))).toEqual([['a', 'b'], ['c;d', 'e']]);
    });
  });

  it('skips Anki header lines at the start and keeps line numbers', () => {
    const text = '#separator:tab\n#html:true\n#notetype column:3\n猫\tねこ\n犬\tいぬ';
    const cards = splitCards(text, tab);
    expect(fb(cards)).toEqual([['猫', 'ねこ'], ['犬', 'いぬ']]);
    expect(cards[0]?.line).toBe(4);
    expect(fb(splitCards('猫\t#a:b\n#x:y\tz', tab))).toEqual([['猫', '#a:b'], ['#x:y', 'z']]);
    expect(detectFaceSep(text)).toBe('tab');
  });

  it('splits 50 000 lines in linear time', () => {
    const text = Array.from({ length: 50_000 }, (_, n) => `語${n}\tnghĩa ${n}`).join('\n');
    const t0 = performance.now();
    const cards = splitCards(text, tab);
    expect(performance.now() - t0).toBeLessThan(1500);
    expect(cards).toHaveLength(50_000);
    expect(cards[49_999]?.line).toBe(50_000);
  });
});

describe('splitCards: a line without the face separator continues the card above', () => {
  const pasted = [
    '周囲\tしゅうい「CHU VI」',
    'いわゆる\tgọi là',
    '用意\tようい「DỤNG Ý」',
    'Sẵn sàng',
    '恵む\tめぐむ「HUỆ」',
    'Cứu trợ; ban cho',
    '強盗\tごうとう「CƯỜNG ĐẠO」',
    'ăn cướp',
    '盗む (ぬすむ): đánh cắp',
    'Vmasu + だす\tbắt đầu làm gì (đột ngột)',
  ].join('\n');
  it('joins continuation lines onto the back of the card above', () => {
    expect(fb(splitCards(pasted, tab))).toEqual([
      ['周囲', 'しゅうい「CHU VI」'],
      ['いわゆる', 'gọi là'],
      ['用意', 'ようい「DỤNG Ý」\nSẵn sàng'],
      ['恵む', 'めぐむ「HUỆ」\nCứu trợ; ban cho'],
      ['強盗', 'ごうとう「CƯỜNG ĐẠO」\năn cướp\n盗む (ぬすむ): đánh cắp'],
      ['Vmasu + だす', 'bắt đầu làm gì (đột ngột)'],
    ]);
  });
  it('keeps the line and source of the card above', () => {
    const c = splitCards(pasted, tab)[2];
    expect(c?.line).toBe(3);
    expect(c?.source).toBe('用意\tようい「DỤNG Ý」\nSẵn sàng');
  });
  it('the next card keeps its own line number', () => {
    expect(splitCards(pasted, tab)[3]?.line).toBe(5);
  });
  it('a first line without a separator stays a missing-face card', () => {
    expect(fb(splitCards('lẻ loi\n猫\tねこ', tab))).toEqual([['lẻ loi', ''], ['猫', 'ねこ']]);
  });
  it('a line without a separator joins the card above, even one that had no back', () => {
    expect(fb(splitCards('a\nb\nc', tab))).toEqual([['a', 'b\nc']]);
    expect(fb(splitCards('猫\t\nねこ', tab))).toEqual([['猫', 'ねこ']]);
  });
  it('a line typed with the separator but no back ("見つめる,") is a card of its own', () => {
    expect(fb(splitCards('猫\tねこ\n金\t\n犬\tいぬ', tab))).toEqual([['猫', 'ねこ'], ['金', ''], ['犬', 'いぬ']]);
  });
  it('a line with an empty front joins the card above', () => {
    expect(fb(splitCards('猫\tねこ\n\tcon mèo', tab))).toEqual([['猫', 'ねこ\ncon mèo']]);
  });
  it('a card an unclosed quote ran on is not joined', () => {
    expect(splitCards('猫\tねこ\n"犬\nいぬ', tab)).toHaveLength(2);
  });
  it('blank lines are skipped, the continuation still joins', () => {
    expect(fb(splitCards('猫\tねこ\n\ncon mèo', tab))).toEqual([['猫', 'ねこ\ncon mèo']]);
  });
  it('swap applies after joining', () => {
    expect(fb(splitCards('猫\tねこ\ncon mèo', { ...tab, swap: true }))).toEqual([['ねこ\ncon mèo', '猫']]);
  });
  it('works for other face separators', () => {
    expect(fb(splitCards('犬 - con chó\nvật nuôi', { ...tab, face: 'dash' }))).toEqual([['犬', 'con chó\nvật nuôi']]);
    expect(fb(splitCards('犬,con chó\nvật nuôi', { ...tab, face: 'comma' }))).toEqual([['犬', 'con chó\nvật nuôi']]);
  });
});

describe('splitCards: with ";" or a custom card separator every record is one card as written', () => {
  it('a multi-line term with labels and arrows stays whole', () => {
    const text = '製造\tせいぞう###～家（か）\n👉 ～に従事している人 → Người hoạt động\n🧠 Ghi nhớ: nghề sáng tạo\t###見つめる\t###猫\tねこ';
    expect(fb(splitCards(text, { face: 'tab', card: { custom: '###' }, swap: false }))).toEqual([
      ['製造', 'せいぞう'],
      ['～家（か）\n👉 ～に従事している人 → Người hoạt động\n🧠 Ghi nhớ: nghề sáng tạo', ''],
      ['見つめる', ''],
      ['猫', 'ねこ'],
    ]);
  });
  it('a record without a separator is not joined to the one above', () => {
    expect(fb(splitCards('猫\tねこ;con mèo', { face: 'tab', card: 'semicolon', swap: false }))).toEqual([
      ['猫', 'ねこ'],
      ['con mèo', ''],
    ]);
  });
});

describe('detectFaceSep with continuation lines', () => {
  it('picks comma when half the lines have one (the rest are wrapped lines)', () => {
    expect(detectFaceSep('用意,ようい\nSẵn sàng\n恵む,めぐむ\nCứu trợ')).toBe('comma');
  });
  it('picks tab when half the lines have one, even if every line has a comma', () => {
    expect(detectFaceSep('用意\tようい, x\nSẵn sàng, y\n恵む\tめぐむ, z\nCứu trợ, ban cho')).toBe('tab');
  });
  it('below half, tab is not picked over a separator on 80% of lines', () => {
    expect(detectFaceSep('a\tb, c\nd, e\nf, g\nh, i\nj, k')).toBe('comma');
  });
});

describe('splitCards: Japanese decks exported with a comma between the faces (Quizlet)', () => {
  const comma = { face: 'comma', card: 'newline', swap: false } as const;
  it('a line whose left side is not a Japanese term is the rest of the card above', () => {
    const text = ['迷い,まよい', 'すみません。駅に迷いました。', 'Xin lỗi, tôi lạc đường đến nhà ga.', '成績,せいせき'].join('\n');
    expect(fb(splitCards(text, comma))).toEqual([
      ['迷い', 'まよい\nすみません。駅に迷いました。\nXin lỗi, tôi lạc đường đến nhà ga.'],
      ['成績', 'せいせき'],
    ]);
  });
  it('a label line ("こと: …", "量る → …") is the rest of the card above', () => {
    const text = ['の / こと,の: dùng cho hành động cụ thể', 'こと: dùng cho khái niệm, quy tắc', '句点,くてん'].join('\n');
    expect(fb(splitCards(text, comma))).toEqual([
      ['の / こと', 'の: dùng cho hành động cụ thể\nこと: dùng cho khái niệm, quy tắc'],
      ['句点', 'くてん'],
    ]);
  });
  it('a term may hold a comma after a short code', () => {
    expect(fb(splitCards('猫,ねこ\n犬,いぬ\nVnai, Vru + ように言う,Đây là mệnh lệnh gián tiếp', comma))).toEqual([
      ['猫', 'ねこ'],
      ['犬', 'いぬ'],
      ['Vnai, Vru + ように言う', 'Đây là mệnh lệnh gián tiếp'],
    ]);
  });
  it('a deck with no Japanese on the left is split at every comma line as before', () => {
    expect(fb(splitCards('cat,con mèo\nXin lỗi, tôi lạc đường', comma))).toEqual([
      ['cat', 'con mèo'],
      ['Xin lỗi', 'tôi lạc đường'],
    ]);
  });
  it('the Japanese check reads the left column before swapping', () => {
    expect(fb(splitCards('猫,con mèo\n犬,con chó\nXin lỗi, tôi lạc đường', { ...comma, swap: true }))).toEqual([
      ['con mèo', '猫'],
      ['con chó\nXin lỗi, tôi lạc đường', '犬'],
    ]);
  });

  describe('a real 2,668-line export', () => {
    const text = quizletComma;
    const cards = splitCards(text, comma);
    const card = (front: string) => cards.find((c) => c.front === front);
    it('splits into 1,655 cards; 6 typed with no back are "Thiếu mặt"', () => {
      expect(detectFaceSep(text)).toBe('comma');
      expect(cards).toHaveLength(1655);
      expect(cards.filter((c) => c.back === '').map((c) => c.front)).toEqual([
        '見つめる',
        '晴れた空',
        'từ thể hiện cảm xúc + ことに',
        'そのうち',
        '絵 -> 点',
        'せったいに + ない',
      ]);
    });
    it('keeps wrapped lines, example sentences and labels on the card they belong to', () => {
      expect(card('用意')?.back).toBe('ようい「DỤNG Ý」\nSẵn sàng');
      expect(card('強盗')?.back).toBe('ごうとう「CƯỜNG ĐẠO」\năn cướp\n盗む (ぬすむ): đánh cắp');
      expect(card('迷い')?.back).toContain('Xin lỗi, tôi lạc đường đến nhà ga.');
      expect(card('の / こと')?.back).toContain('こと: dùng cho khái niệm, quy tắc, tính chất chung, khả năng');
      expect(card('Vnai, Vru + ように言う/頼む/お願い')?.back).toMatch(/^Đây là 1 kiểu mệnh lệnh gián tiếp/);
      expect(cards.at(-1)).toMatchObject({ line: 2668, front: '粗末' });
    });
  });
});
