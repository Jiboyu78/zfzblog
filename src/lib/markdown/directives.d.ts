import type { Element } from 'hast';
import 'mdast-util-directive';
import 'mdast-util-to-hast';

// remark 插件附加给 containerDirective 的数据，由 remark-rehype 的 handler 读取。
declare module 'mdast-util-directive' {
  interface ContainerDirectiveData {
    shokaName?: string;
    shokaHead?: Element;
    encrypted?: boolean;
    encPassword?: string;
    encTitle?: string;
  }
}
