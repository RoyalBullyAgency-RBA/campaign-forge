// The database's shape, read from the app's generated types so that it cannot drift from them.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import type { Database } from "../../src/integrations/supabase/types";

type Public = Database["public"];
export type TableName = keyof Public["Tables"];
export type Row<T extends TableName> = Public["Tables"][T]["Row"];
export type Insert<T extends TableName> = Public["Tables"][T]["Insert"];
export type Update<T extends TableName> = Public["Tables"][T]["Update"];
export type FunctionName = keyof Public["Functions"];
export type FunctionArgs<F extends FunctionName> = Public["Functions"][F]["Args"];
export type FunctionReturns<F extends FunctionName> = Public["Functions"][F]["Returns"];
export type { Json } from "../../src/integrations/supabase/types";

export interface Relationship {
  column: string;
  isOneToOne: boolean;
  references: string;
}

export interface Table {
  /** Each column, and whether it may be null. */
  columns: ReadonlyMap<string, boolean>;
  requiredOnInsert: ReadonlySet<string>;
  relationships: readonly Relationship[];
}

const file = fileURLToPath(new URL("../../src/integrations/supabase/types.ts", import.meta.url));
const source = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.ESNext);

function fail(what: string): never {
  throw new Error(`${file}: ${what}`);
}

function members(node: ts.Node | undefined, what: string): Map<string, ts.PropertySignature> {
  if (node === undefined || !ts.isTypeLiteralNode(node)) return fail(`${what} is not an object type`);
  return new Map(
    node.members
      .filter(ts.isPropertySignature)
      .map((member) => [
        ts.isIdentifier(member.name) || ts.isStringLiteral(member.name)
          ? member.name.text
          : fail(`${what} has a computed key`),
        member,
      ]),
  );
}

const child = (node: ts.Node | undefined, name: string) => members(node, name).get(name)?.type;

function literals(node: ts.Node | undefined, what: string): string[] {
  if (node === undefined || !ts.isTupleTypeNode(node)) return fail(`${what} is not a tuple`);
  return node.elements.map((element) =>
    ts.isLiteralTypeNode(element) && ts.isStringLiteral(element.literal)
      ? element.literal.text
      : fail(`${what} is not text`),
  );
}

function isNullable(type: ts.TypeNode | undefined): boolean {
  if (type === undefined || !ts.isUnionTypeNode(type)) return false;
  return type.types.some((part) => ts.isLiteralTypeNode(part) && part.literal.kind === ts.SyntaxKind.NullKeyword);
}

function readRelationship(node: ts.Node): Relationship {
  const of = members(node, "relationship");
  const [column, ...more] = literals(of.get("columns")?.type, "columns");
  const references = of.get("referencedRelation")?.type;
  if (column === undefined || more.length > 0) return fail("a relationship does not have exactly one column");
  if (references === undefined || !ts.isLiteralTypeNode(references) || !ts.isStringLiteral(references.literal)) {
    return fail("referencedRelation is not text");
  }
  const oneToOne = of.get("isOneToOne")?.type;
  return {
    column,
    references: references.literal.text,
    isOneToOne:
      oneToOne !== undefined && ts.isLiteralTypeNode(oneToOne) && oneToOne.literal.kind === ts.SyntaxKind.TrueKeyword,
  };
}

function readTable(node: ts.Node | undefined): Table {
  const relationships = child(node, "Relationships");
  if (relationships === undefined || !ts.isTupleTypeNode(relationships)) return fail("Relationships is not a tuple");
  return {
    columns: new Map([...members(child(node, "Row"), "Row")].map(([name, { type }]) => [name, isNullable(type)])),
    requiredOnInsert: new Set(
      [...members(child(node, "Insert"), "Insert")]
        .filter(([, { questionToken }]) => questionToken === undefined)
        .map(([name]) => name),
    ),
    relationships: relationships.elements.map(readRelationship),
  };
}

const database = source.statements.find(
  (statement): statement is ts.TypeAliasDeclaration =>
    ts.isTypeAliasDeclaration(statement) && statement.name.text === "Database",
);
const publicSchema = child(database?.type, "public");

const tables = new Map(
  [...members(child(publicSchema, "Tables"), "Tables")].map(([name, { type }]) => [name, readTable(type)]),
);

/** Each database function's arguments, and whether it may be called without one. */
const functions = new Map(
  [...members(child(publicSchema, "Functions"), "Functions")].map(([name, { type }]) => {
    const args = child(type, "Args");
    return [
      name,
      args === undefined || !ts.isTypeLiteralNode(args)
        ? new Map<string, boolean>()
        : new Map([...members(args, "Args")].map(([arg, { questionToken }]) => [arg, questionToken !== undefined])),
    ];
  }),
);

export const isTable = (name: string): name is TableName => tables.has(name);
export const tableNames = (): TableName[] => [...tables.keys()].filter(isTable);

export function tableSchema(name: TableName): Table {
  return tables.get(name) ?? fail(`there is no table ${name}`);
}

export const isFunction = (name: string): name is FunctionName => functions.has(name);

/** What is wrong with a call to a database function, if anything. */
export function badArguments(name: FunctionName, given: string[]): string | undefined {
  const args = functions.get(name) ?? fail(`there is no function ${name}`);
  const unknown = given.filter((arg) => !args.has(arg));
  const missing = [...args].filter(([arg, optional]) => !optional && !given.includes(arg)).map(([arg]) => arg);
  if (unknown.length > 0) return `unknown argument ${unknown.join(", ")}`;
  return missing.length > 0 ? `missing argument ${missing.join(", ")}` : undefined;
}
