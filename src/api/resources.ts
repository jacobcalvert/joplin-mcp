import { createReadStream, existsSync, realpathSync, statSync } from 'fs';
import { basename, isAbsolute, relative, resolve } from 'path';
import FormData from 'form-data';
import { getAllowedAttachmentPaths } from '../config.js';
import type { JoplinResource } from '../types/joplin.js';
import { HttpClient } from './http-client.js';

export interface ResourceUploadProps {
  title?: string;
  filename?: string;
}

/**
 * Binary resource operations.
 */
export class ResourcesApi extends HttpClient {
  private getRealAllowedRoots(): string[] {
    return getAllowedAttachmentPaths().map((allowedPath) => {
      if (existsSync(allowedPath)) {
        return realpathSync(allowedPath);
      }
      return resolve(allowedPath);
    });
  }

  private assertAllowedFilePath(filePath: string): string {
    const allowedRoots = this.getRealAllowedRoots();
    if (allowedRoots.length === 0) {
      throw new Error(
        'Attachment uploads are disabled. Configure [attachments].allowed_paths in joplin-mcp.toml.',
      );
    }

    if (!existsSync(filePath)) {
      throw new Error(`Attachment file not found: ${filePath}`);
    }

    const realFilePath = realpathSync(filePath);
    const stat = statSync(realFilePath);
    if (!stat.isFile()) {
      throw new Error(`Attachment path is not a file: ${filePath}`);
    }

    const isAllowed = allowedRoots.some((root) => {
      const relativePath = relative(root, realFilePath);
      return (
        relativePath === '' ||
        (!relativePath.startsWith('..') && !isAbsolute(relativePath))
      );
    });
    if (!isAllowed) {
      throw new Error(`Attachment path is outside allowed_paths: ${filePath}`);
    }

    return realFilePath;
  }

  async createResourceFromPath(
    filePath: string,
    props: ResourceUploadProps = {},
  ): Promise<JoplinResource> {
    const realFilePath = this.assertAllowedFilePath(filePath);
    const title = props.title || props.filename || basename(realFilePath);
    const filename = props.filename || basename(realFilePath);

    const form = new FormData();
    form.append('data', createReadStream(realFilePath), { filename });
    form.append('props', JSON.stringify({ ...props, title }));

    return this.requestMultipart(
      'POST',
      '/resources',
      form,
    ) as Promise<JoplinResource>;
  }

  async getResource(resourceId: string): Promise<JoplinResource> {
    return this.request(
      'GET',
      `/resources/${resourceId}`,
    ) as Promise<JoplinResource>;
  }
}
