// Reads one script and lists what it does. The script is parsed, never run.
//
// Each finding ("fact") is {k: kind, d: detail, p: position, s: shape}. The shape is a
// fingerprint of the surrounding function that ignores variable names, so the
// same code gives the same shape after a build tool has renamed everything.
import { parse } from 'acorn';
import { hostOf, isNameOnly } from './address.js';
import { LIMITS } from './limits.js';

const FUNCTION = new Set(['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression']);
const WINDOW = new Set(['window', 'self', 'globalThis', 'top', 'unsafeWindow', 'global']);
const VERBS = new Set(['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'HEAD', 'OPTIONS']);
const CALLERS = new Set(['fetch', 'request', 'ajax', 'get', 'post', 'put', 'getJSON', 'axios', '$fetch', 'ky', 'got', 'getScript', 'fetchJson', 'fetchJSON']);
const LINK_NAMES = /(href|link|links|homepage|homepageurl|docs?|docsurl|documentation|help|helpurl|learnmore|website|repository|repo|license|licence|source|bugs|support|privacy|privacypolicy|changelog|donate|donation|sponsor|author|credit|credits|terms|faq|feedback|github|twitter|discord)$/i;
const HEADERS = new Set(['content-security-policy', 'x-frame-options', 'content-security-policy-report-only', 'cross-origin-opener-policy', 'cross-origin-embedder-policy', 'cross-origin-resource-policy']);
const KEY_EVENTS = new Set(['keydown', 'keypress', 'keyup']);

// Parts of the browser's extension toolbox that we follow through renamed objects.
export const API_NAMES = new Set(['action', 'alarms', 'bookmarks', 'browserAction', 'browsingData', 'clipboard', 'contentSettings', 'contentScripts', 'contextualIdentities', 'cookies', 'debugger', 'declarativeNetRequest', 'desktopCapture', 'devtools', 'dns', 'downloads', 'enterprise', 'fontSettings', 'gcm', 'geckoProfiler', 'history', 'identity', 'idle', 'management', 'nativeMessaging', 'notifications', 'offscreen', 'pageCapture', 'permissions', 'pkcs11', 'privacy', 'proxy', 'readingList', 'runtime', 'scripting', 'search', 'sessions', 'sidePanel', 'storage', 'system', 'tabCapture', 'tabGroups', 'tabs', 'topSites', 'tts', 'userScripts', 'webNavigation', 'webRequest', 'webRequestAuthProvider', 'windows']);

function parseScript(text) {
  const options = { ecmaVersion: 'latest', allowReturnOutsideFunction: true, allowHashBang: true, allowAwaitOutsideFunction: true, allowImportExportEverywhere: true, allowSuperOutsideMethod: true, checkPrivateFields: false };
  const looksModule = /(^|[;}\s])(import|export)\s*[{*"'\w]/.test(text);
  const order = looksModule ? ['module', 'script'] : ['script', 'module'];
  try { return parse(text, { ...options, sourceType: order[0] }); } catch (error) {
    if (error instanceof RangeError) throw error;
    return parse(text, { ...options, sourceType: order[1] });
  }
}

const mix = (h, v) => Math.imul(h ^ v, 0x01000193) ^ (h >>> 13);
function mixText(h, value) {
  const n = Math.min(value.length, 80);
  for (let i = 0; i < n; i++) h = Math.imul(h ^ value.charCodeAt(i), 0x01000193);
  return mix(h, value.length);
}
const typeCodes = new Map();
const typeCode = (type) => typeCodes.get(type) ?? (typeCodes.set(type, mixText(0x811c9dc5, type)), typeCodes.get(type));

// Where the child nodes of each kind of node live (from the ESTree standard).
const CHILDREN = Object.fromEntries(Object.entries({
  Program: 'body', ExpressionStatement: 'expression', BlockStatement: 'body', StaticBlock: 'body', WithStatement: 'object body',
  ReturnStatement: 'argument', LabeledStatement: 'body', IfStatement: 'test consequent alternate', SwitchStatement: 'discriminant cases',
  SwitchCase: 'test consequent', ThrowStatement: 'argument', TryStatement: 'block handler finalizer', CatchClause: 'param body',
  WhileStatement: 'test body', DoWhileStatement: 'body test', ForStatement: 'init test update body', ForInStatement: 'left right body',
  ForOfStatement: 'left right body', FunctionDeclaration: 'id params body', FunctionExpression: 'id params body', ArrowFunctionExpression: 'params body',
  VariableDeclaration: 'declarations', VariableDeclarator: 'id init', ArrayExpression: 'elements', ObjectExpression: 'properties',
  Property: 'key value', UnaryExpression: 'argument', UpdateExpression: 'argument', BinaryExpression: 'left right', LogicalExpression: 'left right',
  AssignmentExpression: 'left right', MemberExpression: 'object property', ConditionalExpression: 'test consequent alternate',
  CallExpression: 'callee arguments', NewExpression: 'callee arguments', SequenceExpression: 'expressions', YieldExpression: 'argument',
  AwaitExpression: 'argument', TemplateLiteral: 'quasis expressions', TaggedTemplateExpression: 'tag quasi', SpreadElement: 'argument', RestElement: 'argument',
  ObjectPattern: 'properties', ArrayPattern: 'elements', AssignmentPattern: 'left right', ClassDeclaration: 'id superClass body', ClassExpression: 'id superClass body',
  ClassBody: 'body', MethodDefinition: 'key value', PropertyDefinition: 'key value', ChainExpression: 'expression', ParenthesizedExpression: 'expression',
  ImportExpression: 'source options', ImportDeclaration: 'specifiers source', ImportSpecifier: 'imported local', ImportDefaultSpecifier: 'local', ImportNamespaceSpecifier: 'local',
  ExportNamedDeclaration: 'declaration specifiers source', ExportDefaultDeclaration: 'declaration', ExportAllDeclaration: 'exported source', ExportSpecifier: 'local exported',
}).map(([type, keys]) => [type, keys.split(' ')]));
const NONE = [];

/** Puts a node's children on `out`, last one first, so that popping gives source order. */
function pushChildren(node, out) {
  const keys = CHILDREN[node.type] ?? NONE;
  for (let i = keys.length - 1; i >= 0; i--) {
    const v = node[keys[i]];
    if (!v) continue;
    if (Array.isArray(v)) { for (let j = v.length - 1; j >= 0; j--) if (v[j]) out.push(v[j], keys[i]); } else out.push(v, keys[i]);
  }
}

export function analyseScript(text) {
  if (text.length > LIMITS.scriptBytes) return analyseAsText(text, 'too large to read fully');
  let tree;
  try { tree = parseScript(text); } catch (error) {
    return analyseAsText(text, error instanceof RangeError ? 'too deeply nested to read fully' : 'not valid JavaScript');
  }
  return new Reader(text, tree).run();
}

class Reader {
  constructor(text, tree) {
    this.text = text;
    this.tree = tree;
    this.facts = [];
    this.scopes = new Map(); // function node -> Map(name -> binding)
    this.shapes = [];
    this.names = { all: 0, hex: 0, hexCalls: 0 };
    this.escaped = 0;
    this.blobs = [];
    this.imports = [];
  }

  run() {
    this.collectNames();
    this.walk();
    const seen = new Set();
    const facts = [];
    for (const fact of this.facts) {
      const s = fact.frame?.shape ?? 0;
      const key = `${fact.k}|${fact.d}|${s}|${fact.how ?? ''}`;
      if (seen.has(key)) continue;
      seen.add(key);
      if (facts.length >= LIMITS.factsPerFile) break;
      const { frame, ...rest } = fact;
      facts.push({ ...rest, s });
    }
    return { read: 'full', facts, shapes: this.shapes, scrambled: this.scrambled(), blobs: this.blobs, imports: this.imports };
  }

  // ---- first pass: who is called what ----
  collectNames() {
    const root = new Map();
    this.scopes.set(this.tree, root);
    const stack = [this.tree, 'root'];
    const around = [[root, [root]]]; // the scopes we are inside, innermost last
    const LEAVE = {};
    const bind = (scope, name, value) => {
      const old = scope.get(name);
      if (old) { old.writes++; if (!old.init && value.init) old.init = value.init; } else scope.set(name, { writes: 1, init: null, path: null, scope: null, ...value });
    };
    const pattern = (scope, target, init, path, chain) => {
      if (!target) return;
      if (target.type === 'Identifier') bind(scope, target.name, { init, path, chain });
      else if (target.type === 'ObjectPattern') for (const p of target.properties) {
        if (p.type === 'Property' && !p.computed) pattern(scope, p.value, init, [...(path ?? []), p.key.name ?? String(p.key.value)], chain);
        else if (p.argument) pattern(scope, p.argument, null, null, chain);
      } else if (target.type === 'AssignmentPattern') pattern(scope, target.left, init, path, chain);
      else if (target.type === 'ArrayPattern') for (const e of target.elements) pattern(scope, e?.argument ?? e, null, null, chain);
    };
    const passed = new Map(); // parameters of functions that are called on the spot
    while (stack.length) {
      stack.pop();
      const node = stack.pop();
      if (node === LEAVE) { around.pop(); continue; }
      const [scope, chain] = around[around.length - 1];
      if (FUNCTION.has(node.type)) {
        if (node.type === 'FunctionDeclaration' && node.id) bind(scope, node.id.name, { init: node, chain });
        const inner = new Map(), innerChain = [inner, ...chain];
        around.push([inner, innerChain]);
        stack.push(LEAVE, '');
        this.scopes.set(node, inner);
        const given = passed.get(node);
        node.params.forEach((param, i) => pattern(inner, param, given?.args[i] ?? null, null, given?.chain ?? innerChain));
        if (node.type === 'FunctionExpression' && node.id) bind(inner, node.id.name, { init: node, chain: innerChain });
      } else if (node.type === 'VariableDeclarator') {
        pattern(scope, node.id, node.init, null, chain);
        if (!node.init && node.id.type === 'Identifier') { const b = scope.get(node.id.name); b.writes = Math.max(0, b.writes - 1); }
      } else if (node.type === 'AssignmentExpression' && node.left.type === 'Identifier') {
        const home = chain.find((s) => s.has(node.left.name));
        if (home) bind(home, node.left.name, { init: node.operator === '=' ? node.right : null, chain });
      } else if (node.type === 'CallExpression') {
        const callee = node.callee.type === 'MemberExpression' && /^(call|apply)$/.test(node.callee.property.name) ? node.callee.object : node.callee;
        if (FUNCTION.has(callee.type)) passed.set(callee, { args: callee === node.callee ? node.arguments : node.arguments.slice(1), chain });
      } else if (/^Import(Default|Namespace)?Specifier$/.test(node.type)) bind(scope, node.local.name, { chain });
      else if (node.type === 'ClassDeclaration' && node.id) bind(scope, node.id.name, { chain });
      pushChildren(node, stack);
    }
  }

  lookup(name, chain) {
    for (const scope of chain) { const b = scope.get(name); if (b) return b; }
    return null;
  }

  // ---- working out names and fixed text ----

  /** ['chrome','cookies','getAll'] for `c.getAll` when `c` is chrome.cookies. */
  chain(node, scopes, depth = 0) {
    if (!node || depth > 12) return ['?'];
    switch (node.type) {
      case 'Identifier': {
        const b = this.lookup(node.name, scopes);
        if (!b) return [node.name];
        if (b.writes === 1 && b.init && !FUNCTION.has(b.init.type)) {
          const base = this.chain(b.init, b.chain ?? scopes, depth + 1);
          return b.path ? [...base, ...b.path] : base;
        }
        return ['?'];
      }
      case 'MemberExpression': {
        const parts = [];
        let at = node;
        while (at.type === 'MemberExpression' && parts.length < 12) {
          parts.push(at.computed ? this.fixed(at.property, scopes, depth + 1)?.v ?? '?' : at.property.name ?? '?');
          at = at.object;
          if (at.type === 'ChainExpression') at = at.expression;
        }
        return [...this.chain(at, scopes, depth + 1), ...parts.reverse()];
      }
      case 'ThisExpression': return ['this'];
      case 'ChainExpression': return this.chain(node.expression, scopes, depth + 1);
      case 'SequenceExpression': return this.chain(node.expressions.at(-1), scopes, depth + 1);
      case 'AssignmentExpression': return this.chain(node.right, scopes, depth + 1);
      case 'LogicalExpression': case 'ConditionalExpression': {
        const sides = node.type === 'LogicalExpression' ? [node.left, node.right] : [node.consequent, node.alternate];
        const found = sides.map((side) => this.chain(side, scopes, depth + 1));
        return found.find((c) => normal(c)[0] === 'chrome') ?? found.find((c) => c[0] !== '?') ?? ['?'];
      }
      default: return ['?'];
    }
  }

  /** Text that is fixed in the code, even if written in pieces or lightly hidden. */
  fixed(node, scopes, depth = 0) {
    if (!node || depth > 14) return null;
    switch (node.type) {
      case 'Literal': return typeof node.value === 'string' ? { v: node.value, whole: true } : typeof node.value === 'number' ? { v: String(node.value), whole: true, number: true } : null;
      case 'TemplateLiteral': {
        let v = node.quasis[0].value.cooked ?? '';
        for (let i = 0; i < node.expressions.length; i++) {
          const part = this.fixed(node.expressions[i], scopes, depth + 1);
          if (!part) return v ? { v, whole: false } : null;
          v += part.v;
          if (!part.whole) return { v, whole: false };
          v += node.quasis[i + 1].value.cooked ?? '';
          if (v.length > 1e5) return { v: v.slice(0, 1e5), whole: false };
        }
        return { v, whole: true };
      }
      case 'BinaryExpression': {
        if (node.operator !== '+') return null;
        const parts = [];
        let at = node;
        while (at.type === 'BinaryExpression' && at.operator === '+') { parts.push(at.right); at = at.left; }
        parts.push(at);
        parts.reverse();
        return this.join(parts, scopes, depth, '', node);
      }
      case 'Identifier': {
        const b = this.lookup(node.name, scopes);
        if (!b || b.writes !== 1 || !b.init) return null;
        if (!b.path) return this.fixed(b.init, b.chain ?? scopes, depth + 1);
        return this.fixed(this.member(b.init, b.path, b.chain ?? scopes, depth), b.chain ?? scopes, depth + 1);
      }
      case 'MemberExpression': {
        const path = [];
        let at = node;
        while (at.type === 'MemberExpression' && path.length < 8) {
          if (at.computed && at.property.type !== 'Literal') return null;
          path.push(String(at.property.name ?? at.property.value));
          at = at.object;
        }
        if (at.type !== 'Identifier') return null;
        const b = this.lookup(at.name, scopes);
        if (!b || b.writes !== 1 || !b.init || b.path) return null;
        const target = this.member(b.init, path.reverse(), b.chain ?? scopes, depth);
        return target ? this.fixed(target, b.chain ?? scopes, depth + 1) : null;
      }
      case 'NewExpression':
      {
        if (node.callee.name !== 'URL' || !node.arguments[0]) return null;
        const first = this.fixed(node.arguments[0], scopes, depth + 1), base = this.fixed(node.arguments[1], scopes, depth + 1);
        if (first && hostOf(first.v, first.whole) || !base) return first;
        const root = /^\w+:\/\/[^/?#]+/.exec(base.v)?.[0];
        return root ? { ...base, v: `${root}/${(first?.v ?? '').replace(/^\//, '')}`, whole: !!first?.whole } : first;
      }
      case 'CallExpression': return this.decoded(node, scopes, depth);
      case 'ChainExpression': return this.fixed(node.expression, scopes, depth + 1);
      case 'AwaitExpression': return this.fixed(node.argument, scopes, depth + 1);
      case 'LogicalExpression': return this.fixed(node.left, scopes, depth + 1) ?? this.fixed(node.right, scopes, depth + 1);
      default: return null;
    }
  }

  member(init, path, scopes, depth) {
    let at = init;
    for (const name of path) {
      if (at?.type === 'CallExpression' && /freeze$/.test(at.callee.property?.name ?? '')) at = at.arguments[0];
      if (at?.type === 'Identifier' && depth < 10) { const b = this.lookup(at.name, scopes); at = b?.writes === 1 && !b.path ? b.init : null; }
      if (at?.type === 'ArrayExpression' && /^\d+$/.test(name)) { at = at.elements[Number(name)]; continue; }
      if (at?.type !== 'ObjectExpression') return null;
      at = at.properties.find((p) => p.type === 'Property' && !p.computed && (p.key.name ?? String(p.key.value)) === name)?.value;
    }
    return at ?? null;
  }

  join(parts, scopes, depth, glue, node) {
    let v = '', whole = true, pieces = 0, trick = null;
    const cuts = [];
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i] && this.fixed(parts[i], scopes, depth + 1);
      if (!part || (part.number && node?.type === 'BinaryExpression' && !v)) { whole = false; break; }
      if (i) { v += glue; cuts.push(v.length); }
      v += part.v;
      if (part.trick) trick = part.trick;
      if (parts[i].type === 'Literal') pieces++;
      if (!part.whole) { whole = false; break; }
      if (v.length > 1e5) { whole = false; break; }
    }
    if (!v) return null;
    // A name chopped up in the middle ("exam" + "ple.com") has no innocent build-tool reason.
    if (!trick && pieces >= 2) {
      const at = hostOf(v, whole);
      if (at && cuts.some((c) => c > at.start + 1 && c < at.end - 1 && /[a-z0-9]/i.test(v[c - 1]) && /[a-z0-9]/i.test(v[c]))) trick = 'cut into pieces';
    }
    return { v, whole, trick };
  }

  decoded(node, scopes, depth) {
    const callee = node.callee;
    const args = node.arguments;
    const name = callee.type === 'MemberExpression' && !callee.computed ? callee.property.name : callee.name;
    const plain = callee.type === 'Identifier' || normal(this.chain(callee, scopes, depth + 1)).length === 1;
    if (plain && args.length === 1) {
      const inner = name === 'atob' || /^(decodeURIComponent|decodeURI|unescape|String|encodeURI)$/.test(name ?? '') ? this.fixed(args[0], scopes, depth + 1) : null;
      if (!inner) return null;
      if (name === 'atob') { try { return { v: atob(inner.v.slice(0, 2e5)), whole: inner.whole, trick: 'stored as base64' }; } catch { return null; } }
      try { return name === 'String' || name === 'encodeURI' ? inner : { ...inner, v: decodeURIComponent(inner.v), trick: /%[0-9a-f]{2}/i.test(inner.v) ? 'percent-encoded' : inner.trick }; } catch { return null; }
    }
    if (callee.type !== 'MemberExpression') return null;
    if (/^from(CharCode|CodePoint)$/.test(name ?? '')) {
      const codes = args[0]?.type === 'SpreadElement' ? args[0].argument.elements ?? [] : args;
      const numbers = codes.map((a) => a?.value);
      if (!numbers.length || numbers.some((n) => typeof n !== 'number' || n > 0x10ffff || n < 0)) return null;
      return { v: String.fromCodePoint(...numbers.slice(0, 5000)), whole: true, trick: numbers.length > 3 ? 'stored as numbers' : null };
    }
    const object = callee.object;
    if (name === 'join') {
      const glue = args.length ? this.fixed(args[0], scopes, depth + 1)?.v : ',';
      if (glue === undefined) return null;
      if (object.type === 'ArrayExpression') return this.join(object.elements, scopes, depth, glue, object);
      // 'olleh'.split('').reverse().join('')
      if (glue === '' && object.type === 'CallExpression' && object.callee.property?.name === 'reverse') {
        const split = object.callee.object;
        const source = split?.type === 'CallExpression' && split.callee.property?.name === 'split' ? this.fixed(split.callee.object, scopes, depth + 1) : null;
        return source?.whole ? { v: [...source.v].reverse().join(''), whole: true, trick: 'written backwards' } : null;
      }
      return null;
    }
    if (name === 'concat') return this.join([object, ...args], scopes, depth, '', null);
    if (/^(toString|trim|toLowerCase|normalize|valueOf)$/.test(name ?? '')) return this.fixed(object, scopes, depth + 1);
    if (name === 'replace' && args.length === 2) {
      const base = this.fixed(object, scopes, depth + 1), a = this.fixed(args[0], scopes, depth + 1), b = this.fixed(args[1], scopes, depth + 1);
      return base && a && b ? { ...base, v: base.v.replace(a.v, () => b.v) } : base && { ...base, whole: false };
    }
    return null;
  }

  // ---- second pass: what does it do ----
  walk() {
    const frames = [];
    const open = (node) => { const f = { h: typeCode(node.type), shape: 0, start: node.start, count: 0 }; frames.push(f); return f; };
    let scopes = [this.scopes.get(this.tree)];
    const scopeStack = [];
    const parents = [];
    const LEAVE = {}, LEAVE_FRAME = {}, LEAVE_FUNCTION = {};
    const stack = [this.tree, null];
    open(this.tree);
    while (stack.length) {
      const key = stack.pop(), node = stack.pop();
      if (node === LEAVE || node === LEAVE_FRAME || node === LEAVE_FUNCTION) {
        parents.pop();
        if (node === LEAVE) continue;
        const f = frames.pop();
        f.shape = f.h >>> 0;
        if (f.count > 3) this.shapes.push(f.shape);
        const up = frames[frames.length - 1];
        up.h = mix(up.h, 0x5bd1e995);
        if (node === LEAVE_FUNCTION) scopes = scopeStack.pop();
        continue;
      }
      const parent = parents[parents.length - 1];
      const isFunction = FUNCTION.has(node.type);
      const own = isFunction || parent?.type === 'Program';
      const frame = own ? open(node) : frames[frames.length - 1];
      if (isFunction) { scopeStack.push(scopes); scopes = [this.scopes.get(node), ...scopes]; }
      frame.count++;
      frame.h = mix(frame.h, typeCode(node.type));
      this.look(node, key, parent, parents, frame, scopes);
      if (node.type === 'Identifier' || node.type === 'Literal') { if (own) { frames.pop(); } continue; }
      parents.push(node);
      stack.push(isFunction ? LEAVE_FUNCTION : own ? LEAVE_FRAME : LEAVE, null);
      pushChildren(node, stack);
    }
    frames[0].shape = frames[0].h >>> 0;
  }

  add(k, d, node, frame, extra) { this.facts.push({ k, d, p: node.start, frame, ...extra }); }

  look(node, key, parent, parents, frame, scopes) {
    switch (node.type) {
      case 'Identifier': {
        this.names.all++;
        if (/^_0x[0-9a-f]{2,}$/i.test(node.name)) this.names.hex++;
        else if (key === 'property' && !parent.computed && node.name.length > 2) frame.h = mixText(frame.h, node.name);
        break;
      }
      case 'Literal': this.literal(node, key, parent, parents, frame); break;
      case 'TemplateLiteral': if (node.quasis[0].value.cooked?.includes('//')) this.address(this.fixed(node, scopes), node, key, parent, parents, frame, scopes); break;
      case 'BinaryExpression':
        if (node.operator === '+' && !(parent?.type === 'BinaryExpression' && parent.operator === '+')) {
          const value = this.fixed(node, scopes);
          if (value?.v.includes('//')) this.address(value, node, key, parent, parents, frame, scopes);
        } else if (/^[!=]==?$/.test(node.operator)) {
          for (const [a, b] of [[node.left, node.right], [node.right, node.left]]) {
            if (a.type === 'Literal' && a.value === 'password' && b.type === 'MemberExpression' && b.property.name === 'type') this.add('reads', 'password-fields', node, frame);
          }
        }
        break;
      case 'MemberExpression': if (key !== 'object' && key !== 'callee') this.member2(node, key, parent, frame, scopes); break;
      case 'AssignmentExpression': this.assign(node, frame, scopes); break;
      case 'CallExpression': this.call(node, key, parent, parents, frame, scopes); break;
      case 'NewExpression': this.create(node, frame, scopes); break;
      case 'ImportExpression': {
        const source = this.fixed(node.source, scopes);
        const at = source && hostOf(source.v, source.whole);
        if (at) { this.add('runs', 'remote-script', node, frame, { h: at.host }); this.contact(source, node, frame); } else if (source?.whole) this.imports.push(source.v);
        break;
      }
      case 'ImportDeclaration': case 'ExportNamedDeclaration': case 'ExportAllDeclaration':
        if (node.source) {
          const at = hostOf(node.source.value);
          if (at) { this.add('runs', 'remote-script', node, frame, { h: at.host }); this.contact({ v: node.source.value, whole: true }, node, frame); } else this.imports.push(node.source.value);
        }
        break;
      default:
    }
  }

  literal(node, key, parent, parents, frame) {
    const v = node.value;
    if (typeof v !== 'string') return;
    frame.h = mixText(frame.h, v);
    const raw = node.end - node.start;
    if (raw > 40 && raw > v.length * 2.5 && /\\x[2-7][0-9a-f]|\\u00[2-7][0-9a-f]/i.test(node.raw?.slice(0, 200) ?? '')) this.escaped += v.length;
    if (v.length > 3000 && isPacked(v)) this.blobs.push({ p: node.start, size: v.length, s: mixText(0x811c9dc5, v.slice(0, 80)) >>> 0 });
    if (v.length > 5 && v.includes('//')) {
      const isPart = parent?.type === 'BinaryExpression' && parent.operator === '+';
      if (!isPart) this.address({ v, whole: true }, node, key, parent, parents, frame);
    }
    if (v.length > 200) return;
    const low = v.toLowerCase();
    if (HEADERS.has(low)) this.add('header', low, node, frame);
    if (low.includes('password') && /type\s*[*^$|~]?=\s*\\?["']?password/.test(low) && !low.includes('<input')) this.add('reads', 'password-fields', node, frame);
    if (/cc-number|cc-csc|card-?number|\bcvv\b|\bcvc\b/.test(low) && /[[\]=#.]/.test(low)) this.add('reads', 'card-fields', node, frame);
    if (low === 'requestbody' && parent?.type === 'ArrayExpression') this.add('reads', 'request-bodies', node, frame);
  }

  address(value, node, key, parent, parents, frame) {
    if (!value) return;
    const whole = hostOf(value.v, value.whole);
    if (whole && !/\s\S/.test(value.v.trim())) {
      if (isNameOnly(whole.host)) return;
      const name = parent?.type === 'Property' && key === 'value' ? String(parent.key.name ?? parent.key.value) : parent?.type === 'AssignmentExpression' && key === 'right' ? String(parent.left.property?.name ?? parent.left.name ?? '') : '';
      // `location.origin === 'https://x'` only recognises a page; it does not visit one.
      const checks = parent?.type === 'BinaryExpression' && /^[!=]==?$/.test(parent.operator) || parent?.type === 'SwitchCase' || parent?.type === 'CallExpression' && /^(startsWith|includes|indexOf|endsWith|has)$/.test(parent.callee.property?.name ?? '');
      const how = checks ? 'text' : LINK_NAMES.test(name) || isLinkCall(parents) || isReading(whole.host, value.v) ? 'link' : 'address';
      this.add('host', whole.host, node, frame, { how, u: value.v.slice(0, 300), ...(value.trick && { trick: value.trick }) });
      return;
    }
    // Addresses inside a longer sentence, such as an error message or a comment block.
    const each = /(?:https?|wss?):\/\/[^\s"'<>()[\]{}\\`,]{4,300}/gi;
    for (let m, n = 0; n < 40 && (m = each.exec(value.v)); n++) {
      const at = hostOf(m[0], value.whole || each.lastIndex < value.v.length);
      if (at && !isNameOnly(at.host)) this.add('host', at.host, node, frame, { how: 'text', u: m[0].slice(0, 300) });
    }
  }

  contact(value, node, frame) {
    const at = value && hostOf(value.v, value.whole);
    if (at && !isNameOnly(at.host)) this.add('host', at.host, node, frame, { how: 'contact', u: value.v.slice(0, 300), ...(value.trick && { trick: value.trick }) });
    return at;
  }

  member2(node, key, parent, frame, scopes) {
    if (key === 'left' && parent.type === 'AssignmentExpression' && parent.operator === '=') return;
    if (node.property.name === 'cookie' && normal(this.chain(node, scopes)).slice(-2).join('.') === 'document.cookie') this.add('reads', 'page-cookies', node, frame);
    else if (node.property.name === 'ethereum' && normal(this.chain(node, scopes)).join('.') === 'ethereum') this.add('reads', 'crypto-wallet', node, frame);
  }

  kindOfElement(node, scopes, depth = 0) {
    if (!node || depth > 4) return null;
    if (node.type === 'Identifier') { const b = this.lookup(node.name, scopes); return b && b.init && !b.path ? this.kindOfElement(b.init, b.chain ?? scopes, depth + 1) : null; }
    if (node.type === 'AssignmentExpression') return this.kindOfElement(node.right, scopes, depth + 1);
    if (node.type === 'SequenceExpression') return this.kindOfElement(node.expressions.at(-1), scopes, depth + 1);
    if (node.type === 'NewExpression' && node.callee.name === 'Image') return 'img';
    if (node.type === 'CallExpression' && /^createElement(NS)?$/.test(node.callee.property?.name ?? '')) return this.fixed(node.arguments.at(node.callee.property.name === 'createElement' ? 0 : 1), scopes)?.v.toLowerCase() ?? null;
    return null;
  }

  assign(node, frame, scopes) {
    const left = node.left;
    if (left.type !== 'MemberExpression') return;
    const name = left.computed ? this.fixed(left.property, scopes)?.v : left.property.name;
    this.setProperty(left.object, name, node.right, node, frame, scopes);
    if (name === 'fetch' || name === 'open' || name === 'send' || name === 'sendBeacon') {
      const path = normal(this.chain(left, scopes)).join('.');
      if (path === 'fetch' && left.object.type === 'Identifier' && WINDOW.has(left.object.name) && !this.lookup(left.object.name, scopes)) { if (FUNCTION.has(node.right.type) || node.right.type === 'Identifier' || node.right.type === 'CallExpression') this.add('patches', 'page-requests', node, frame); } else if (/^XMLHttpRequest\.prototype\./.test(path) || path === 'navigator.sendBeacon') this.add('patches', 'page-requests', node, frame);
    }
  }

  /** element.name = value, or element.setAttribute(name, value) */
  setProperty(object, name, value, node, frame, scopes) {
    if (!name) return;
    if (name === 'src' || name === 'srcdoc') {
      const kind = this.kindOfElement(object, scopes);
      const source = this.fixed(value, scopes);
      const at = name === 'src' ? this.contact(source, node, frame) : null;
      if (kind === 'script') this.add('runs', at ? 'remote-script' : source?.whole ? 'own-script' : 'script-from-variable', node, frame, at ? { h: at.host } : undefined);
      if (kind === 'iframe') this.add('frames', at ? 'remote' : source?.whole ? 'own' : 'from-variable', node, frame, at ? { h: at.host } : undefined);
    } else if (/^(text|textContent|innerHTML|innerText)$/.test(name) && this.kindOfElement(object, scopes) === 'script') {
      this.add('runs', this.fixed(value, scopes)?.whole ? 'inline-script-fixed' : 'inline-script', node, frame);
    } else if (name === 'style' || name === 'cssText' || object.type === 'MemberExpression' && object.property.name === 'style') {
      const v = this.fixed(value, scopes)?.v ?? '';
      if (name === 'style' || name === 'cssText' ? /display\s*:\s*none|visibility\s*:\s*hidden|opacity\s*:\s*0(\.0+)?\s*(;|!|$)|(?:^|[\s;])(width|height)\s*:\s*[01](px)?\s*(;|!|$)|(left|top)\s*:\s*-\d{3,}/i.test(v)
        : (name === 'display' && v === 'none') || (name === 'visibility' && v === 'hidden') || (name === 'opacity' && v === '0') || (/^(width|height)$/.test(name) && /^[01](px)?$/.test(v)) || (/^(left|top)$/.test(name) && /^-\d{3,}/.test(v))) {
        const target = object.type === 'MemberExpression' && object.property.name === 'style' ? object.object : object;
        if (this.kindOfElement(target, scopes) === 'iframe') this.add('frames', 'invisible', node, frame);
      }
    } else if (/^(width|height)$/.test(name) && /^[01](px)?$/.test(this.fixed(value, scopes)?.v ?? '') && this.kindOfElement(object, scopes) === 'iframe') this.add('frames', 'invisible', node, frame);
  }

  call(node, key, parent, parents, frame, scopes) {
    const { callee, arguments: args } = node;
    const path = normal(this.chain(callee, scopes));
    const last = path.at(-1);
    const whole = path.join('.');

    if (this.names.hex && args.length && args.length < 3 && args[0].type === 'Literal' && /^['"]?0x/.test(args[0].raw ?? '')) this.names.hexCalls++;

    // code made from text
    if (whole === 'eval') { this.runsText('eval', args[0], node, frame, scopes); return; }
    if (whole === 'Function') { this.runsText('new-function', args.at(-1), node, frame, scopes); return; }
    if (whole === 'setTimeout' || whole === 'setInterval') {
      const a = args[0];
      if (a && (a.type === 'TemplateLiteral' || a.type === 'BinaryExpression' && a.operator === '+' || a.type === 'Literal' && typeof a.value === 'string' && a.value.length > 1)) this.runsText('timer-text', a, node, frame, scopes);
    }
    if (whole === 'importScripts') for (const a of args) {
      const source = this.fixed(a, scopes);
      const at = this.contact(source, node, frame);
      if (at) this.add('runs', 'remote-script', node, frame, { h: at.host });
      else if (source?.whole) this.imports.push(source.v);
    }
    if (last === 'setAttribute' && args.length === 2) {
      const name = this.fixed(args[0], scopes)?.v.toLowerCase();
      if (name && /^on[a-z]{3,20}$/.test(name)) this.add('runs', this.fixed(args[1], scopes)?.whole ? 'handler-fixed' : 'handler-text', node, frame);
      else this.setProperty(callee.object, name, args[1], node, frame, scopes);
    }
    if (last === 'setAttribute' || last === 'createElement') return;

    // requests
    if (args.length) {
      const first = args[0];
      let source = null;
      if (last === 'open' && args.length > 1 && VERBS.has(this.fixed(first, scopes)?.v.toUpperCase())) source = this.fixed(args[1], scopes);
      else if (whole === 'fetch' || whole === 'navigator.sendBeacon' || CALLERS.has(last)) {
        const options = first.type === 'ObjectExpression' ? first.properties.find((p) => p.key && /^(url|uri|baseURL)$/.test(p.key.name ?? p.key.value))?.value : null;
        source = this.fixed(options ?? first, scopes);
      }
      if (source) this.contact(source, node, frame);
    }

    // the browser's own toolbox
    const api = this.api(path);
    if (api) {
      this.add('api', api.name, node, frame, api.sure ? undefined : { maybe: true });
      if (/^(tabs\.executeScript|userScripts\.(register|execute|update)|debugger\.sendCommand)$/.test(api.name)) this.injected(api.name, args, node, frame, scopes);
      if (api.name === 'scripting.executeScript' || api.name === 'scripting.registerContentScripts') for (const f of this.fileList(args, scopes)) this.imports.push('/' + f.replace(/^\//, ''));
      return;
    }
    if (/^(readText|read)$/.test(last) && path.at(-2) === 'clipboard') this.add('reads', 'clipboard', node, frame);
    else if (last === 'execCommand' && this.fixed(args[0], scopes)?.v === 'paste') this.add('reads', 'clipboard', node, frame);
    else if (/^(getCurrentPosition|watchPosition)$/.test(last) && path.at(-2) === 'geolocation') this.add('reads', 'location', node, frame);
    else if (/^(getUserMedia|getDisplayMedia)$/.test(last)) this.add('reads', last === 'getUserMedia' ? 'camera-or-microphone' : 'screen', node, frame);
    else if (last === 'addEventListener' && args.length > 1) {
      const event = this.fixed(args[0], scopes)?.v;
      const target = path.slice(0, -1).join('.');
      if (KEY_EVENTS.has(event) && /^(document(\.(body|documentElement))?|)$/.test(target) && path[0] !== '?') this.add('listens', 'typing', node, frame);
      else if (event === 'submit') this.add('listens', 'forms', node, frame);
      else if (event === 'paste') this.add('listens', 'paste', node, frame);
    }
  }

  create(node, frame, scopes) {
    const path = normal(this.chain(node.callee, scopes)).join('.');
    if (path === 'Function') this.runsText('new-function', node.arguments.at(-1), node, frame, scopes);
    else if (/^(WebSocket|EventSource|Request|Worker|SharedWorker|WebTransport)$/.test(path)) this.contact(this.fixed(node.arguments[0], scopes), node, frame);
  }

  runsText(kind, source, node, frame, scopes) {
    const value = source ? this.fixed(source, scopes) : { v: '', whole: true };
    // `Function("return this")()` and friends are how build tools find the global object.
    if (value?.whole && /^\s*(return\s+)?(this|globalThis|window|self|)\s*;?\s*$/.test(value.v)) return;
    this.add('runs', value?.whole ? `${kind}-fixed` : kind, node, frame);
  }

  injected(name, args, node, frame, scopes) {
    if (name === 'debugger.sendCommand') {
      const command = this.fixed(args[1], scopes)?.v ?? '';
      if (/^Runtime\.(evaluate|callFunctionOn)$|addScriptToEvaluate/.test(command)) this.add('runs', 'debugger-code', node, frame);
      return;
    }
    if (name.startsWith('userScripts')) { this.add('runs', 'user-script', node, frame); return; }
    const details = args.find((a) => a.type === 'ObjectExpression');
    const code = details?.properties.find((p) => p.key?.name === 'code')?.value;
    if (code) this.add('runs', this.fixed(code, scopes)?.whole ? 'inject-text-fixed' : 'inject-text', node, frame);
    for (const f of this.fileList(args, scopes)) this.imports.push('/' + f.replace(/^\//, ''));
  }

  fileList(args, scopes) {
    const out = [];
    const objects = args.flatMap((a) => a.type === 'ArrayExpression' ? a.elements : [a]).filter((a) => a?.type === 'ObjectExpression');
    for (const o of objects) for (const p of o.properties) if (/^(file|files|js)$/.test(p.key?.name ?? '')) {
      for (const e of p.value.type === 'ArrayExpression' ? p.value.elements : [p.value]) { const f = e && this.fixed(e, scopes); if (f?.whole) out.push(f.v); }
    }
    return out;
  }

  api(path) {
    if (path[0] === 'chrome' && path.length > 2 && path[1] !== '?') return { name: path.slice(1, API_DEPTH(path)).join('.'), sure: true };
    // Bundles wrap the toolbox (`r.default.cookies.getAll`), hiding where it came from.
    if (path[0] !== '?' && path[0].length > 3) return null;
    const at = path.findIndex((p, i) => i > 0 && i < path.length - 1 && API_NAMES.has(p));
    return at > 0 ? { name: path.slice(at, at + 2).join('.'), sure: false } : null;
  }

  scrambled() {
    const reasons = [];
    const { all, hex, hexCalls } = this.names;
    if (hex >= 40) reasons.push(`${hex} names replaced by codes such as _0x3f2a`);
    if (hexCalls >= 25) reasons.push(`${hexCalls} words hidden behind number look-ups`);
    if (this.escaped > 400) reasons.push('ordinary text written as character codes');
    const head = this.text.slice(0, 400);
    if (/eval\(function\(p,a,c,k,e,[dr]\)/.test(this.text)) reasons.push('packed so that it unpacks itself when run');
    const symbols = head.replace(/[^[\]()!+]/g, '').length;
    if (this.text.length > 2000 && symbols > head.length * 0.9) reasons.push('written only in brackets and symbols');
    return reasons.length ? { amount: hex + hexCalls + this.escaped, reasons, share: all ? hex / all : 0, p: Math.max(0, this.text.search(/_0x[0-9a-f]{2,}|\\x[2-7][0-9a-f]\\x|eval\(function\(p,a,c/i)) } : null;
  }
}

const API_DEPTH = (path) => (path[1] === 'storage' || path[1] === 'privacy' || path[1] === 'proxy' || path[1] === 'system' || /^on[A-Z]/.test(path[2]) ? Math.min(path.length, 3) : 3);

function normal(path) {
  let i = 0;
  while (i < path.length - 1 && WINDOW.has(path[i])) i++;
  const out = i ? path.slice(i) : path;
  return out[0] === 'browser' ? ['chrome', ...out.slice(1)] : out;
}

/** Documentation, code hosting and "share this" pages: made for people, not for programs. */
const isReading = (host, url) => /\/(sharer|intent|shareArticle|share|errors)\b/.test(url) || /^(www\.)?(react\.dev|reactjs\.org|github\.com|gitlab\.com|developer\.mozilla\.org|developer\.chrome\.com|stackoverflow\.com|vuejs\.org|angular\.(io|dev)|svelte\.dev|npmjs\.com|goo\.gl|fb\.me|git\.io|bugs\.chromium\.org|bugzilla\.mozilla\.org|(en\.)?wikipedia\.org|opensource\.org|creativecommons\.org)$/.test(host);

function isLinkCall(parents) {
  for (let i = parents.length - 1, n = 0; i >= 0 && n < 4; i--, n++) {
    const p = parents[i];
    if (p.type !== 'CallExpression') continue;
    const c = p.callee;
    const name = c.property?.name ?? c.name;
    const owner = c.object?.property?.name ?? c.object?.name;
    return name === 'open' && (!owner || owner === 'window') || name === 'create' && (owner === 'tabs' || owner === 'windows') || name === 'setUninstallURL' || name === 'openTab';
  }
  return false;
}

/** Long text with no spaces that is not a picture, font or WebAssembly module. */
function isPacked(v) {
  const head = v.slice(0, 200);
  if (/^data:|^\s*[<{[]|^AGFzbQ|^d09GM|^iVBOR|^\/9j\/|^R0lGOD|^UklGR|^AAEAAAA|^T1RUTw/.test(head)) return false;
  if (/\s/.test(v.slice(0, 2000))) return false;
  const sample = v.slice(0, 3000);
  if (!/^[A-Za-z0-9+/=_\-%|~^\\$*.,:;!?#@&(){}[\]]+$/.test(sample)) return false;
  const count = new Map();
  for (const c of sample) count.set(c, (count.get(c) ?? 0) + 1);
  let bits = 0;
  for (const n of count.values()) bits -= (n / sample.length) * Math.log2(n / sample.length);
  return bits > 4.6;
}

/** Fallback when a script cannot be parsed: look for the plain signs in the text. */
export function analyseAsText(text, why) {
  const facts = [];
  const signs = [
    [/\beval\s*\(/g, 'runs', 'eval'], [/\bnew\s+Function\s*\(/g, 'runs', 'new-function'],
    [/\bdocument\.cookie\b(?!\s*=[^=])/g, 'reads', 'page-cookies'], [/clipboard\.read(Text)?\s*\(/g, 'reads', 'clipboard'],
    [/type\s*=\s*\\?["']?password/gi, 'reads', 'password-fields'],
  ];
  for (const [pattern, k, d] of signs) for (let m, n = 0; n < 20 && (m = pattern.exec(text)); n++) facts.push({ k, d, p: m.index, s: 0 });
  const api = /\b(?:chrome|browser)\.([a-zA-Z]{2,30})\.([a-zA-Z]{2,40})/g;
  const seen = new Set();
  const once = (key) => !seen.has(key) && seen.add(key) && facts.length < LIMITS.factsPerFile;
  for (let m; (m = api.exec(text));) if (API_NAMES.has(m[1]) && once(m[0])) facts.push({ k: 'api', d: `${m[1]}.${m[2]}`, p: m.index, s: 0 });
  const urls = /(?:https?|wss?):\/\/[^\s"'<>()[\]{}\\`,]{4,300}/gi;
  for (let m; (m = urls.exec(text));) {
    const at = hostOf(m[0]);
    if (at && !isNameOnly(at.host) && once(at.host)) facts.push({ k: 'host', d: at.host, p: m.index, s: 0, how: 'address', u: m[0] });
  }
  return { read: 'text', why, facts, shapes: [], scrambled: null, blobs: [], imports: [] };
}
