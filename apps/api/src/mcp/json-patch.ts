import { z } from 'zod';

const path = z
  .string()
  .regex(/^(\/([^~/]|~[01])+)+$/)
  .describe('JSON Pointer, como /projects/0/tagline/pt');

export const patchOperationSchema = z.discriminatedUnion('op', [
  z.object({ op: z.literal('add'), path, value: z.json() }),
  z.object({ op: z.literal('replace'), path, value: z.json() }),
  z.object({ op: z.literal('remove'), path }),
]);
export type PatchOperation = z.infer<typeof patchOperationSchema>;

export class PatchError extends Error {}

export function applyPatch<T>(document: T, operations: PatchOperation[]): T {
  const result = structuredClone(document);
  for (const operation of operations) applyOperation(result, operation);
  return result;
}

function applyOperation(root: unknown, operation: PatchOperation) {
  const keys = operation.path
    .slice(1)
    .split('/')
    .map((key) => key.replaceAll('~1', '/').replaceAll('~0', '~'));
  const last = keys.pop()!;
  const fail = () => {
    throw new PatchError(`Caminho inexistente: ${operation.path}`);
  };

  let parent = root;
  for (const key of keys) {
    if (!parent || typeof parent !== 'object' || !Object.hasOwn(parent, key))
      fail();
    parent = (parent as Record<string, unknown>)[key];
  }

  if (Array.isArray(parent)) {
    const index =
      last === '-' && operation.op === 'add' ? parent.length : Number(last);
    const limit = operation.op === 'add' ? parent.length : parent.length - 1;
    if ((last !== '-' && !/^\d+$/.test(last)) || !(index <= limit)) fail();
    if (operation.op === 'add') parent.splice(index, 0, operation.value);
    else if (operation.op === 'replace') parent[index] = operation.value;
    else parent.splice(index, 1);
    return;
  }

  if (!parent || typeof parent !== 'object' || !Object.hasOwn(parent, last))
    fail();
  const target = parent as Record<string, unknown>;
  if (operation.op === 'remove') delete target[last];
  else target[last] = operation.value;
}
