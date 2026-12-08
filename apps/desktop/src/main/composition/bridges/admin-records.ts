/**
 * The records store remains Admin-owned. Views and other surfaces use the narrow
 * collection port through composition, not the underlying connection or tables.
 */
export { createRecords, type RecordsService } from '@difm/admin/adapters';
