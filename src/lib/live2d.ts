import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { features, live2d } from '../config/site.ts';

/** Vite 裁剪依赖和组件渲染使用同一份模型配置。缺资源时无需发起模型请求。 */
export function resolveModels(root = join(process.cwd(), 'public/models')) {
  if (!features.live2d || !existsSync(join(root, 'live2dcubismcore.min.js'))) return [];

  return live2d.models.flatMap((model) => {
    const dir = join(root, model.id);
    if (!existsSync(dir)) return [];
    const entries = readdirSync(dir).filter((name) => name.endsWith('.model3.json'));
    const file = entries.includes(model.file) ? model.file : entries[0];
    return file ? [{ ...model, file }] : [];
  });
}
