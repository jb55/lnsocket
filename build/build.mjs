import * as esbuild from 'esbuild'

const common = { bundle: true, external: ['node:net'], legalComments: 'none', logLevel: 'info' }

await esbuild.build({
	...common,
	entryPoints: ['build/node-entry.cjs'],
	outfile: 'dist/lnsocket.cjs',
	platform: 'node',
	format: 'cjs',
	target: 'node18',
})

await esbuild.build({
	...common,
	entryPoints: ['build/browser-entry.js'],
	outfile: 'dist/js/lnsocket.js',
	platform: 'browser',
	format: 'iife',
	target: 'es2022',
	minify: true,
})
