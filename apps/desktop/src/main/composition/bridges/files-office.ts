import { bindEmbeddedEditors } from '../../views/embedded.ts';
import { liveRecord, type TrashService } from '../../trash/service.ts';
import { type DesktopCommands } from '../../commands/service.ts';
import { bindLibraryFileActions } from './library-files.ts';
import { createImageRaster, readLibraryText } from './library-io.ts';
import { registerTrashTable } from '../../trash/sql.ts';
import { wireFiles } from '../../../features/files/main/index.ts';
import { type DesktopLibrary } from './library-resources.ts';

export function wireFilesPage({ commands, views, library, trash, fileActions, ...ports }: Omit<Parameters<typeof wireFiles>[0], 'navigate' | 'office' | 'library' | 'files' | 'readText' | 'trash' | 'visibility' | 'download' | 'importPaths' | 'raster'> & {
  commands: DesktopCommands; views: { editors: Pick<ReturnType<typeof bindEmbeddedEditors>, 'officeRequest' | 'officeItem'> }; library: DesktopLibrary; trash: TrashService;
  fileActions: ReturnType<typeof bindLibraryFileActions>;
}) {
  wireFiles({ ...ports, raster: createImageRaster({ width: 1600, height: 1200, quality: 85 }), library: library.library, files: library.files,
    download: (id) => fileActions.export({ id }), importPaths: (filePaths) => fileActions.drop({ filePaths }),
    readText: (item) => readLibraryText({ item, files: library.files, readWord: library.readWord, readExcerpt: library.readExcerpt, maxChars: 20_000 }),
    visibility: { boards: liveRecord('designBoard', 'b.id'), pages: liveRecord('view', 'editable_views.id') },
    trash: { move: trash.move, visibleSql: liveRecord('fileFolder', 'file_folders.id'),
      register: (options) => registerTrashTable(trash, 'fileFolder', ports.db, 'file_folders', {
        ...options, title: 'name', kind: "'Folder'",
      }) },
    navigate: (page, caller) => {
      if (caller.chatScope?.openPage) caller.chatScope.openPage(page);
      else commands.navigate({ page });
    }, office: { request: views.editors.officeRequest, item: views.editors.officeItem } });
}
