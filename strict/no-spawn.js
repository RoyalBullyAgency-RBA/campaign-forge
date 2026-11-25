// Test code in e2e/ starts no process: a native child such as curl would get past the network guard,
// which only reaches Node. The network guard's own test may start Node, and only with the permission
// model on, so that the child can start nothing itself.

const spawners = ["child_process", "node:child_process", "cluster", "node:cluster"];
const why = "a process that test code starts can reach the network past the guard in e2e/no-network.ts";
const restricted = `Test code starts no process: ${why}.`;

const anyProcess = [
  {
    selector: `Literal[value=/^(node:)?(child_process|cluster)$/]:not(ImportDeclaration > Literal)`,
    message: `Do not load child_process or cluster: ${why}.`,
  },
  {
    selector: "MemberExpression[object.name='process'][property.name=/^(binding|_linkedBinding|dlopen)$/]",
    message: `Do not reach Node's internals or native addons: ${why}.`,
  },
];

const spawn = "CallExpression[callee.name='spawn']";
const onlyGuardedNode = [
  {
    selector: `${spawn}:not([arguments.0.type='MemberExpression'][arguments.0.object.name='process'][arguments.0.property.name='execPath'])`,
    message: "Start only process.execPath, which inherits the network guard.",
  },
  {
    selector: `${spawn}:not([arguments.1.type='ArrayExpression'][arguments.1.elements.0.value='--permission'])`,
    message: "Pass --permission first, so that the child cannot start a process of its own.",
  },
  {
    selector: `${spawn} > ObjectExpression > Property[key.name=/^(env|shell|argv0)$/]`,
    message: "Keep the inherited environment, which loads the network guard, and start no shell.",
  },
  {
    selector: "Identifier[name='spawn']:not(CallExpression > Identifier.callee):not(ImportSpecifier > Identifier)",
    message: "Call spawn directly, so that the rules above see each call.",
  },
  {
    selector: "ImportSpecifier[imported.name='spawn'][local.name!='spawn']",
    message: "Import spawn under its own name, so that the rules above see each call.",
  },
];

/** @type {import("eslint").Linter.Config[]} */
export const noSpawn = [
  {
    files: ["e2e/**"],
    rules: {
      "no-restricted-imports": ["error", { paths: spawners.map((name) => ({ name, message: restricted })) }],
      "no-restricted-syntax": ["error", ...anyProcess],
    },
  },
  {
    files: ["e2e/no-network.spec.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: spawners.map((name) =>
            name.endsWith("child_process")
              ? { name, allowImportNames: ["spawn"], message: "Only spawn, under the rules below." }
              : { name, message: restricted },
          ),
        },
      ],
      "no-restricted-syntax": ["error", ...anyProcess, ...onlyGuardedNode],
    },
  },
];
