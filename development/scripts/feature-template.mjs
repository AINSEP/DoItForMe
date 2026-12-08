export const layers = ['core', 'adapters', 'tools', 'react', 'testing'];
export const exportKey = (layer) => layer === 'core' ? '.' : './' + layer;

export function featureManifest(name) {
  return {
    name: '@difm/' + name, version: '0.0.0', private: true, type: 'module', kind: 'feature',
    engines: { node: '>=24' },
    exports: Object.fromEntries(layers.map((layer) => [exportKey(layer), {
      '@difm/source': `./src/${layer}/index.ts`,
      types: `./dist/${layer}/index.d.ts`,
      default: `./dist/${layer}/index.js`,
    }])),
    files: ['dist'],
    dependencies: { '@difm/commands': 'workspace:*', '@difm/contracts': 'workspace:*' },
  };
}

export const buildProject = {
  extends: '../../tsconfig.base.json',
  compilerOptions: {
    composite: true, declaration: true, declarationMap: true,
    lib: ['ES2023', 'DOM', 'DOM.Iterable'], module: 'NodeNext', moduleResolution: 'NodeNext',
    jsx: 'react-jsx', types: ['node', 'react'], rewriteRelativeImportExtensions: true,
    rootDir: 'src', outDir: 'dist',
  },
  include: ['src/**/*.ts', 'src/**/*.tsx', 'src/**/*.mts', 'src/**/*.cts'],
  exclude: ['src/**/*.test.*', 'src/**/*.spec.*'],
  references: [{ path: '../../packages/contracts' }, { path: '../../packages/commands' }],
};

export const sourceProject = {
  extends: './tsconfig.build.json',
  compilerOptions: {
    composite: false, declaration: false, declarationMap: false, noEmit: true,
    rootDir: '../..', customConditions: ['@difm/source'],
  },
};
