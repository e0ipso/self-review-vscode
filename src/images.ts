import * as v from 'vscode';
import * as fs from 'node:fs/promises';
import { join, extname } from 'node:path';
import { randomUUID } from 'node:crypto';
import * as core from '@self-review/core';
import type { Attachment } from '@self-review/types';
import type { Review } from './review';
const types: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
};
export class Images {
  links = new Map<string, Attachment>();
  urls = new Map<string, string>();
  pending = new WeakMap<v.CommentThread, Attachment[]>();
  constructor(public dir: string) {}
  async store(bytes: Uint8Array, type: string) {
    const ext = Object.keys(types).find((k) => types[k] === type);
    if (!ext || !bytes.length || bytes.length > core.MAX_IMAGE_BYTES)
      throw Error('Choose a PNG, JPEG, GIF or WebP up to ' + core.MAX_IMAGE_BYTES + ' bytes.');
    const id = randomUUID(),
      path = join(this.dir, id + '.' + ext);
    await fs.mkdir(this.dir, { recursive: true });
    await fs.writeFile(path, bytes);
    const url = v.Uri.file(path).toString();
    const a = { id, fileName: id + '.' + ext, mediaType: type, data: Uint8Array.from(bytes).buffer };
    this.urls.set(id, url);
    const link = '![Image](' + url + ')';
    this.links.set(link, a);
    return { a, link };
  }
  async hydrate(review: Review) {
    for (const n of review.model.notes)
      for (const item of [n, ...(n.replies ?? [])])
        for (const a of item.attachments ?? []) {
          const result = await core.readAttachment(review.session, a.fileName);
          if (result.ok) {
            const stored = await this.store(new Uint8Array(result.data), a.mediaType);
            this.urls.set(a.id, this.urls.get(stored.a.id)!);
          } else review.error(result.message);
        }
  }
  async pick({ thread, text }: v.CommentReply) {
    const [uri] = (await v.window.showOpenDialog({ filters: { Images: Object.keys(types) } })) ?? [];
    if (!uri) return;
    if ((await fs.stat(uri.fsPath)).size > core.MAX_IMAGE_BYTES) throw Error('Image is too large.');
    const { a, link } = await this.store(
      await fs.readFile(uri.fsPath),
      types[extname(uri.fsPath).slice(1).toLowerCase()],
    );
    // A unique matching comment input can be edited with the stable workspace API.
    const docs = v.workspace.textDocuments.filter(
      (d) =>
        d.uri.scheme === 'comment' &&
        d.uri.authority.toLowerCase() === 'selfreview' &&
        d.getText() === text,
    );
    if (docs.length === 1) {
      const edit = new v.WorkspaceEdit();
      edit.insert(docs[0].uri, docs[0].positionAt(text.length), '\n' + link);
      if (await v.workspace.applyEdit(edit)) return;
    }
    const list = [...(this.pending.get(thread) ?? []), a];
    this.pending.set(thread, list);
    thread.label = list.length + ' image(s) attached to next comment';
  }
  extract(text: string, review: Review, thread?: v.CommentThread) {
    const attachments = [...((thread && this.pending.get(thread)) || [])];
    for (const [link, a] of this.links)
      if (text.includes(link)) {
        attachments.push(a);
        text = text.replaceAll(link, '');
      }
    const total = review.model.notes
      .flatMap((n) => [n, ...(n.replies ?? [])])
      .reduce((sum, n) => sum + (n.attachments?.length ?? 0), 0);
    if (total + attachments.length > core.MAX_REVIEW_ATTACHMENTS)
      throw Error('Too many images in this review.');
    if (!text.trim() && !attachments.length) throw Error('Enter a comment.');
    return { body: text.trim() || 'See attached image.', attachments };
  }
  register() {
    const kind = v.DocumentDropOrPasteEditKind.Empty.append('selfReview', 'image');
    return v.languages.registerDocumentPasteEditProvider(
      { scheme: 'comment' },
      {
        provideDocumentPasteEdits: async (doc, _ranges, data) => {
          if (doc.uri.authority.toLowerCase() !== 'selfreview') return;
          for (const [mime, item] of data) {
            const file = item.asFile();
            if (!file) continue;
            const type = mime.startsWith('image/')
              ? mime
              : types[extname(file.name).slice(1).toLowerCase()];
            if (type) {
              const { link } = await this.store(await file.data(), type);
              return [new v.DocumentPasteEdit(link, 'Attach image', kind)];
            }
          }
        },
      },
      { pasteMimeTypes: ['image/*', 'files'], providedPasteEditKinds: [kind] },
    );
  }
}
