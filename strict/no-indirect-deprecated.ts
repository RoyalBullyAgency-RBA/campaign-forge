// @typescript-eslint/no-deprecated sees a deprecated property wherever it is named, through a dot, brackets or
// destructuring, but not where a function reads it by a name given as a value. This rule covers those functions.
import { AST_NODE_TYPES, ESLintUtils, type TSESTree } from "@typescript-eslint/utils";
import ts from "typescript";

/** Functions that read a property of their first argument by the name in their second. */
const readers = new Map([
  ["Reflect", new Set(["get", "getOwnPropertyDescriptor"])],
  ["Object", new Set(["getOwnPropertyDescriptor"])],
]);

function readerName({ callee }: TSESTree.CallExpression): string | undefined {
  if (callee.type !== AST_NODE_TYPES.MemberExpression || callee.computed) return undefined;
  const { object, property } = callee;
  if (object.type !== AST_NODE_TYPES.Identifier || property.type !== AST_NODE_TYPES.Identifier) return undefined;
  return readers.get(object.name)?.has(property.name) === true ? `${object.name}.${property.name}` : undefined;
}

/** The names a key can be: each string or number literal in its type. */
function names(type: ts.Type): string[] {
  return (type.isUnion() ? type.types : [type]).flatMap((part) =>
    part.isStringLiteral() || part.isNumberLiteral() ? [String(part.value)] : [],
  );
}

/** The deprecation of the property, on any declaration of it, in any type the target can be. */
function deprecation(checker: ts.TypeChecker, target: ts.Type, name: string): string | undefined {
  for (const part of target.isUnion() ? target.types : [target]) {
    for (const declaration of checker.getPropertyOfType(part, name)?.declarations ?? []) {
      const tag = ts.getJSDocDeprecatedTag(declaration);
      if (tag !== undefined) return ts.getTextOfJSDocComment(tag.comment) ?? "";
    }
  }
  return undefined;
}

export const noIndirectDeprecated = ESLintUtils.RuleCreator.withoutDocs({
  meta: {
    type: "problem",
    messages: {
      indirect:
        "`{{name}}` is deprecated{{reason}}, and {{reader}} hides that from @typescript-eslint/no-deprecated. Use it directly, and list the raise in strict/raises.json.",
    },
    schema: [],
    defaultOptions: [],
  },
  create(context) {
    const services = ESLintUtils.getParserServices(context);
    const checker = services.program.getTypeChecker();
    return {
      CallExpression(node) {
        const reader = readerName(node);
        const [target, key] = node.arguments;
        if (reader === undefined || target === undefined || key === undefined) return;
        if (target.type === AST_NODE_TYPES.SpreadElement || key.type === AST_NODE_TYPES.SpreadElement) return;
        const targetType = services.getTypeAtLocation(target);
        for (const name of names(services.getTypeAtLocation(key))) {
          const reason = deprecation(checker, targetType, name);
          if (reason === undefined) continue;
          context.report({ node: key, messageId: "indirect", data: { name, reader, reason: reason === "" ? "" : ` (${reason})` } });
        }
      },
    };
  },
});

const strict = { meta: { name: "strict" }, rules: { "no-indirect-deprecated": noIndirectDeprecated } };

/**
 * ESLint's types for a rule and typescript-eslint's do not match, so, as typescript-eslint types its own plugin, this
 * has only the plugin's name in its type. ESLint finds the rules by name when it runs.
 */
export const plugin: { meta: { name: string } } = strict;
