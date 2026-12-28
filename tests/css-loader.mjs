// Lets a Node test import app.js, whose first line pulls in style.css for
// Vite. The stylesheet's contents are irrelevant to DOM behaviour tests, so
// every .css module loads as an empty default export. Registered from the
// test file via module.register before the dynamic import of app.js.
export async function load(url, context, nextLoad) {
  if (url.endsWith('.css')) {
    return { format: 'module', source: 'export default {};', shortCircuit: true };
  }
  return nextLoad(url, context);
}
