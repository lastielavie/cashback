import type { KnipConfig } from 'knip'

const config: KnipConfig = {
  entry: ['api/**/*.ts'],
  ignore: [
    'src/components/ui/**',
    'src/components/layout/app-title.tsx',
  ],
}

export default config