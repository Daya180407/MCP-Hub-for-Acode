export interface JsonSchema {
  type?: string | string[];
  required?: string[];
  properties?: Record<string, JsonSchema>;
  items?: JsonSchema;
  enum?: unknown[];
  minimum?: number;
  maximum?: number;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  additionalProperties?: boolean;
}

export function validate(schema: JsonSchema | undefined, value: unknown, path = ""): string[] {
  const errors: string[] = [];
  if (!schema) return errors;
  const p = path || "value";

  if (schema.type) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    const ok = types.some((t) => checkType(t, value));
    if (!ok) errors.push(`${p}: expected ${types.join("|")}`);
  }

  if (schema.enum && !schema.enum.includes(value)) {
    errors.push(`${p}: must be one of ${schema.enum.join(", ")}`);
  }

  if (typeof value === "string") {
    if (schema.minLength !== undefined && value.length < schema.minLength)
      errors.push(`${p}: min length ${schema.minLength}`);
    if (schema.maxLength !== undefined && value.length > schema.maxLength)
      errors.push(`${p}: max length ${schema.maxLength}`);
    if (schema.pattern) {
      try {
        const re = new RegExp(schema.pattern);
        if (!re.test(value)) errors.push(`${p}: pattern mismatch`);
      } catch {
        // ignore bad pattern
      }
    }
  }

  if (typeof value === "number") {
    if (schema.minimum !== undefined && value < schema.minimum)
      errors.push(`${p}: min ${schema.minimum}`);
    if (schema.maximum !== undefined && value > schema.maximum)
      errors.push(`${p}: max ${schema.maximum}`);
  }

  if (Array.isArray(value) && schema.items) {
    value.forEach((v, i) => {
      errors.push(...validate(schema.items, v, `${p}[${i}]`));
    });
  }

  if (value && typeof value === "object" && !Array.isArray(value)) {
    const obj = value as Record<string, unknown>;
    if (schema.required) {
      for (const r of schema.required) {
        if (obj[r] === undefined || obj[r] === null) {
          errors.push(`${p}.${r}: required`);
        }
      }
    }
    if (schema.properties) {
      for (const [k, sub] of Object.entries(schema.properties)) {
        if (obj[k] !== undefined) {
          errors.push(...validate(sub, obj[k], `${p}.${k}`));
        }
      }
    }
  }

  return errors;
}

function checkType(t: string, v: unknown): boolean {
  switch (t) {
    case "string":
      return typeof v === "string";
    case "number":
      return typeof v === "number" && !Number.isNaN(v);
    case "integer":
      return typeof v === "number" && Number.isInteger(v);
    case "boolean":
      return typeof v === "boolean";
    case "array":
      return Array.isArray(v);
    case "object":
      return v !== null && typeof v === "object" && !Array.isArray(v);
    case "null":
      return v === null;
    default:
      return true;
  }
}
