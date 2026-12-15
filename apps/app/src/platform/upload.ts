// Type entry for TypeScript and tests. Metro picks `upload.native.ts` or `upload.web.ts` at
// build time.
export {
  deleteFile,
  putFile,
  type DeleteFile,
  type PutFile,
  type PutFileRequest,
  type PutFileResult,
} from './upload.web';
