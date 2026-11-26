// The paths of the app's routes, read from the JSX tree so that no way of writing one goes unseen.
import ts from "typescript";

/** Each path the elements of React Router's `Route` in `source` declare, joined to the path of the route around it. */
export function routesOf(file: string, source: string): string[] {
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.ESNext, true, ts.ScriptKind.TSX);
  const paths: string[] = [];

  function fail(node: ts.Node, why: string): never {
    const { line, character } = tree.getLineAndCharacterOfPosition(node.getStart());
    throw new Error(
      `${file}:${String(line + 1)}:${String(character + 1)}: the route test cannot read ${node.getText().split("\n")[0] ?? ""}: ${why}. ` +
        `Write it as <Route path="/..." element={...} />, or teach e2e/app-routes.ts to read it.`,
    );
  }

  function pathOf(route: ts.Node, attribute: ts.JsxAttribute): string {
    const value = attribute.initializer;
    if (value !== undefined && ts.isStringLiteral(value)) return value.text;
    const inner = value !== undefined && ts.isJsxExpression(value) ? value.expression : undefined;
    if (inner !== undefined && (ts.isStringLiteral(inner) || ts.isNoSubstitutionTemplateLiteral(inner))) {
      return inner.text;
    }
    return fail(route, "its path is not a string");
  }

  // The names React Router's Route and Routes have here: the name, an alias of it, or `Router.Route` for a namespace.
  const route = new Set<string>();
  const routes = new Set<string>();
  for (const statement of tree.statements) {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier)) continue;
    if (!/^react-router(-dom)?$/.test(statement.moduleSpecifier.text)) continue;
    const bindings = statement.importClause?.namedBindings;
    if (bindings !== undefined && ts.isNamespaceImport(bindings)) {
      route.add(`${bindings.name.text}.Route`);
      routes.add(`${bindings.name.text}.Routes`);
    }
    if (bindings !== undefined && ts.isNamedImports(bindings)) {
      for (const { name, propertyName } of bindings.elements) {
        if ((propertyName ?? name).text === "Route") route.add(name.text);
        if ((propertyName ?? name).text === "Routes") routes.add(name.text);
      }
    }
  }

  const openingOf = (node: ts.Node) =>
    ts.isJsxElement(node) ? node.openingElement : ts.isJsxSelfClosingElement(node) ? node : undefined;

  /** Inside `Routes` or a `Route`, only a `Route` declares routes: anything else could hide some. */
  function onlyRoutesIn(node: ts.JsxElement): void {
    for (const child of node.children) {
      if (ts.isJsxText(child) && child.text.trim() === "") continue;
      if (ts.isJsxExpression(child) && child.expression === undefined) continue;
      const opening = openingOf(child);
      if (opening !== undefined && route.has(opening.tagName.getText())) continue;
      fail(child, `it is inside <${node.openingElement.tagName.getText()}> but is not a <Route>`);
    }
  }

  function visit(node: ts.Node, parent: string): void {
    const opening = openingOf(node);
    if (ts.isJsxElement(node) && routes.has(node.openingElement.tagName.getText())) onlyRoutesIn(node);
    if (opening === undefined || !route.has(opening.tagName.getText())) {
      ts.forEachChild(node, (child) => {
        visit(child, parent);
      });
      return;
    }
    let path: string | undefined;
    for (const attribute of opening.attributes.properties) {
      if (!ts.isJsxAttribute(attribute)) return fail(opening, "it spreads its props");
      const name = attribute.name.getText();
      if (name === "index") return fail(opening, "it is an index route");
      if (name === "path") path = pathOf(opening, attribute);
    }
    if (ts.isJsxElement(node)) onlyRoutesIn(node);
    const children = ts.isJsxElement(node) ? node.children : [];
    if (path === undefined && !children.some((child) => ts.isJsxElement(child) || ts.isJsxSelfClosingElement(child))) {
      return fail(opening, "it has no path and no routes inside it");
    }
    const full =
      path === undefined ? parent : path.startsWith("/") || path === "*" ? path : `${parent.replace(/\/$/, "")}/${path}`;
    if (path !== undefined) paths.push(full);
    for (const attribute of opening.attributes.properties) visit(attribute, full);
    for (const child of children) visit(child, full);
  }

  visit(tree, "");
  if (paths.length === 0) throw new Error(`${file}: the route test found no <Route path=...> of react-router-dom at all.`);
  return paths;
}
