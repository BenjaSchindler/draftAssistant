// Parser for OP.GG MCP's "class-serialization" text format.
//
// The text has a header of `class Name: field1,field2,...` lines, a blank line,
// then ONE nested expression built from:
//   - Constructors:  ClassName(arg, arg, ...)   → object, args zipped to the
//                                                  class's declared fields
//   - Arrays:        [item, item, ...]
//   - Strings:       "double quoted"
//   - Literals:      numbers, true, false, null
//
// Example:
//   class Root: champion,data
//   class Data: damage_type
//   Root("AHRI", Data("AP"))
// parses to { champion: "AHRI", data: { damage_type: "AP" } }

export type OpggValue =
  | string
  | number
  | boolean
  | null
  | OpggValue[]
  | { [k: string]: OpggValue };

export function parseOpggResponse(text: string): OpggValue {
  const sep = text.indexOf("\n\n");
  const header = sep >= 0 ? text.slice(0, sep) : "";
  const body = (sep >= 0 ? text.slice(sep + 2) : text).trim();
  const schema = parseHeader(header);
  return new Parser(body, schema).parse();
}

function parseHeader(block: string): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const line of block.split("\n")) {
    const m = line.match(/^class\s+(\w+):\s*(.*)$/);
    if (m) {
      map.set(
        m[1],
        m[2]
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
      );
    }
  }
  return map;
}

class Parser {
  private i = 0;
  constructor(
    private readonly s: string,
    private readonly schema: Map<string, string[]>,
  ) {}

  parse(): OpggValue {
    this.ws();
    return this.value();
  }

  private ws() {
    while (this.i < this.s.length && /\s/.test(this.s[this.i])) this.i++;
  }

  private value(): OpggValue {
    this.ws();
    const ch = this.s[this.i];
    if (ch === '"') return this.string();
    if (ch === "[") return this.array();
    return this.tokenOrConstructor();
  }

  private string(): string {
    this.i++; // opening quote
    let out = "";
    while (this.i < this.s.length && this.s[this.i] !== '"') {
      if (this.s[this.i] === "\\" && this.i + 1 < this.s.length) {
        out += this.s[this.i + 1];
        this.i += 2;
      } else {
        out += this.s[this.i++];
      }
    }
    this.i++; // closing quote
    return out;
  }

  private array(): OpggValue[] {
    this.i++; // [
    const out: OpggValue[] = [];
    this.ws();
    if (this.s[this.i] === "]") {
      this.i++;
      return out;
    }
    for (;;) {
      out.push(this.value());
      this.ws();
      if (this.s[this.i] === ",") {
        this.i++;
        continue;
      }
      if (this.s[this.i] === "]") {
        this.i++;
        break;
      }
      break; // malformed; stop gracefully
    }
    return out;
  }

  private tokenOrConstructor(): OpggValue {
    const start = this.i;
    while (this.i < this.s.length && /[A-Za-z0-9_.\-+]/.test(this.s[this.i])) {
      this.i++;
    }
    const token = this.s.slice(start, this.i);
    if (this.s[this.i] === "(") {
      return this.constructor_(token);
    }
    // literal
    if (token === "true") return true;
    if (token === "false") return false;
    if (token === "null" || token === "") return null;
    const num = Number(token);
    return Number.isNaN(num) ? token : num;
  }

  private constructor_(className: string): OpggValue {
    this.i++; // (
    const args: OpggValue[] = [];
    this.ws();
    if (this.s[this.i] !== ")") {
      for (;;) {
        args.push(this.value());
        this.ws();
        if (this.s[this.i] === ",") {
          this.i++;
          continue;
        }
        if (this.s[this.i] === ")") break;
        break;
      }
    }
    this.i++; // )

    const fields = this.schema.get(className);
    if (!fields) return { __class: className, __args: args } as OpggValue;
    const obj: { [k: string]: OpggValue } = {};
    fields.forEach((f, idx) => {
      obj[f] = idx < args.length ? args[idx] : null;
    });
    return obj;
  }
}
