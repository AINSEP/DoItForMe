import { createContext, useContext, useEffect, useState } from 'react';
import type { EditorTranslate } from './toolbar.js';
import { Image } from '@tiptap/extension-image';
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react';

export type EditorImage = { id: string; label: string };
export type EditorImageSource = {
  images: readonly EditorImage[];
  resolve(input: { id: string }): Promise<string | undefined>;
};

export const EditorTranslation = createContext<EditorTranslate>((key) => key);

const scheme = 'library-image:';
export const imageReference = ({ id }: { id: string }) => scheme + id;

function readReference({ value }: { value: unknown }) {
  const match = typeof value === 'string' && /^library-image:([a-z\d][a-z\d_-]{0,99})$/iu.exec(value);
  return match ? match[1] : undefined;
}

function ImageView({ node, resolve }: NodeViewProps & { resolve: EditorImageSource['resolve'] }) {
  const t = useContext(EditorTranslation);
  const id = readReference({ value: node.attrs['src'] });
  const label = String(node.attrs['alt'] ?? '');
  const [asset, setAsset] = useState<{ id: string; src: string | undefined }>();
  useEffect(() => {
    if (!id) return;
    let canceled = false;
    const show = (src: string | undefined) => { if (!canceled) setAsset({ id, src }); };
    void resolve({ id }).then(show, () => show(undefined));
    return () => { canceled = true; };
  }, [id, resolve]);
  return <NodeViewWrapper className="difm-editor-image">
    {id && asset?.id === id && asset.src ? <img alt={label} src={asset.src} draggable={false} />
      : <span>{t(id && asset?.id !== id ? 'Loading {label}…' : '{label} is unavailable in the Library.', { label: label || t('Image') })}</span>}
  </NodeViewWrapper>;
}

export function libraryImage({ resolve }: { resolve: EditorImageSource['resolve'] }) {
  return Image.extend({
    parseHTML: () => [{ tag: 'span[data-library-image]', getAttrs: (element) => ({
      src: element.getAttribute('data-library-image'), alt: element.getAttribute('aria-label'),
    }) }],
    renderHTML: ({ node }) => ['span', {
      'data-library-image': node.attrs['src'], 'aria-label': node.attrs['alt'],
    }],
    addNodeView: () => ReactNodeViewRenderer((props) => <ImageView {...props} resolve={resolve} />),
  });
}
