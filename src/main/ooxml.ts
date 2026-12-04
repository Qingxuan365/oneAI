/**
 * Office Open XML 共用轻量工具：实体解码、属性读取、流式分词与受限 DOM 树解析。
 * 供 office-preview、docx-preview 与 pptx-theme / pptx-layout 共用。
 */

const ENTITY: Record<string, string> = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };

export function decodeXmlText(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, body: string) => {
    if (body[0] === '#') {
      const code = body[1] === 'x' || body[1] === 'X' ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    }
    return ENTITY[body] ?? whole;
  });
}

export function attr(tag: string, name: string): string | undefined {
  const match = new RegExp(`\\s${name}=(?:"([^"]*)"|'([^']*)')`).exec(tag);
  return match ? decodeXmlText(match[1] ?? match[2] ?? '') : undefined;
}

export type XmlToken =
  | { type: 'text'; text: string; cdata: boolean }
  | { type: 'open'; tag: string; rawAttrs: string; selfClosing: boolean }
  | { type: 'close'; tag: string };

const XML_TOKEN_SOURCE = String.raw`<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[([\s\S]*?)\]\]>|<(\/?)([\w:-]+)([^>]*)>|([^<]+)`;

/** 遍历 XML 词法单元；回调返回 false 时提前中止（供大文档流式截断使用）。返回是否完整消费全部输入。 */
export function tokenizeXml(xml: string, onToken: (token: XmlToken) => boolean | void): boolean {
  const re = new RegExp(XML_TOKEN_SOURCE, 'g');
  let expectedIndex = 0;
  for (let match = re.exec(xml); match; match = re.exec(xml)) {
    if (match.index !== expectedIndex) return false;
    expectedIndex = re.lastIndex;
    if (match[1] !== undefined) {
      if (onToken({ type: 'text', text: match[1], cdata: true }) === false) return true;
      continue;
    }
    if (match[5] !== undefined) {
      if (onToken({ type: 'text', text: decodeXmlText(match[5]), cdata: false }) === false) return true;
      continue;
    }
    if (match[3] === undefined) continue;
    const isClose = match[2] === '/';
    const tag = match[3];
    const rawAttrs = match[4] ?? '';
    if (!isClose) {
      const selfClosing = rawAttrs.endsWith('/');
      const cleanAttrs = selfClosing ? rawAttrs.slice(0, -1) : rawAttrs;
      if (onToken({ type: 'open', tag, rawAttrs: cleanAttrs, selfClosing }) === false) return true;
    } else if (onToken({ type: 'close', tag }) === false) {
      return true;
    }
  }
  return expectedIndex === xml.length;
}

export interface XmlNode {
  tag: string;
  attrs: Record<string, string>;
  children: XmlNode[];
  text: string;
}

const ATTR_RE = /([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

function parseAttrs(rawAttrs: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  if (!rawAttrs) return attrs;
  ATTR_RE.lastIndex = 0;
  for (let match = ATTR_RE.exec(rawAttrs); match; match = ATTR_RE.exec(rawAttrs)) {
    attrs[match[1]] = decodeXmlText(match[2] ?? match[3] ?? '');
  }
  return attrs;
}

export interface ParseXmlOptions {
  /** 严格校验标签匹配与闭合；损坏时返回 null */
  strict?: boolean;
  /** 自动展开 mc:AlternateContent 为其 mc:Choice 的子节点 */
  unwrapAlternateContent?: boolean;
  /** 节点数量上限，防止恶意嵌套或超大 XML 耗尽内存 */
  maxNodes?: number;
}

/** 将 XML 解析为轻量树结构；超出上限或严格模式下格式错误返回 null */
export function parseXml(xml: string, options: ParseXmlOptions = {}): XmlNode | null {
  const { strict = false, unwrapAlternateContent = true, maxNodes = 100000 } = options;
  if (!xml) return null;
  const stack: XmlNode[] = [];
  let root: XmlNode | null = null;
  let nodeCount = 0;
  let broken = false;

  const pushCompleted = (node: XmlNode, parent: XmlNode | undefined) => {
    if (!parent) {
      if (!root) root = node;
      else if (strict) broken = true;
      return;
    }
    if (unwrapAlternateContent && node.tag === 'mc:AlternateContent') {
      const choice = node.children.find((item) => item.tag === 'mc:Choice');
      if (choice) parent.children.push(...choice.children);
      return;
    }
    parent.children.push(node);
  };

  const consumed = tokenizeXml(xml, (token) => {
    if (token.type === 'text') {
      const current = stack[stack.length - 1];
      if (current) current.text += token.text;
      else if (strict && token.text.trim() !== '') {
        broken = true;
        return false;
      }
      return;
    }
    if (token.type === 'open') {
      if (++nodeCount > maxNodes) {
        broken = true;
        return false;
      }
      if (!stack.length && root && strict) {
        broken = true;
        return false;
      }
      const node: XmlNode = { tag: token.tag, attrs: parseAttrs(token.rawAttrs), children: [], text: '' };
      if (token.selfClosing) pushCompleted(node, stack[stack.length - 1]);
      else stack.push(node);
      return;
    }
    if (stack.length === 0) {
      if (strict) {
        broken = true;
        return false;
      }
      return;
    }
    if (strict && stack[stack.length - 1].tag !== token.tag) {
      broken = true;
      return false;
    }
    for (let i = stack.length - 1; i >= 0; i--) {
      if (stack[i].tag === token.tag) {
        while (stack.length > i) {
          const closed = stack.pop()!;
          pushCompleted(closed, stack[stack.length - 1]);
        }
        break;
      }
    }
  });

  if (broken || (strict && (!consumed || stack.length > 0))) return null;
  return root;
}

export function childOf(node: XmlNode | null | undefined, tag: string): XmlNode | undefined {
  return node?.children.find((item) => item.tag === tag);
}

export function childrenOf(node: XmlNode | null | undefined, tag?: string): XmlNode[] {
  if (!node) return [];
  return tag ? node.children.filter((item) => item.tag === tag) : node.children;
}

export function numAttr(node: XmlNode | null | undefined, name: string): number | undefined {
  const raw = node?.attrs[name];
  if (raw === undefined || raw === '') return undefined;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export function boolAttr(node: XmlNode | null | undefined, name: string): boolean | undefined {
  const raw = node?.attrs[name];
  if (raw === '1' || raw === 'true') return true;
  if (raw === '0' || raw === 'false') return false;
  return undefined;
}
