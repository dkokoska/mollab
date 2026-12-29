export {
  getPortablePackInfo,
  exportPortableWorkspaceJson,
  importPortableWorkspaceJson,
  restoreSamplePack,
  startCleanWorkspace,
  renderLocalDossierHtml,
} from "./localApi/core";

import { localApiPart01 } from "./localApi/part01";
import { localApiPart02 } from "./localApi/part02";
import { localApiPart03 } from "./localApi/part03";
import { localApiPart04 } from "./localApi/part04";
import { localApiPart05 } from "./localApi/part05";

export const localMolLabApi = {
  ...localApiPart01,
  ...localApiPart02,
  ...localApiPart03,
  ...localApiPart04,
  ...localApiPart05,
};
