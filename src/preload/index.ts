import { contextBridge, ipcRenderer } from 'electron'
import type {
  CollectionInput,
  CollectionItem,
  ResearchInput,
  ResearchItem,
  TesseraApi
} from '../shared/types'
import type { AiRunOptions } from '../shared/ai-types'

const api: TesseraApi = {
  ai: {
    detect: () => ipcRenderer.invoke('ai:detect'),
    run: (opts: AiRunOptions) => ipcRenderer.invoke('ai:run', opts)
  },
  collection: {
    listImages: (collectionId) => ipcRenderer.invoke('collection:listImages', collectionId),
    addImageData: (collectionId, data, mimeType, caption) =>
      ipcRenderer.invoke('collection:addImageData', collectionId, data, mimeType, caption ?? null),
    addImageUrl: (collectionId, url, caption) =>
      ipcRenderer.invoke('collection:addImageUrl', collectionId, url, caption ?? null),
    removeImage: (imageId) => ipcRenderer.invoke('collection:removeImage', imageId),
    reorderImages: (collectionId, orderedIds) =>
      ipcRenderer.invoke('collection:reorderImages', collectionId, orderedIds),
    listAppraisals: (collectionId) =>
      ipcRenderer.invoke('collection:listAppraisals', collectionId),
    latestAppraisal: (collectionId) =>
      ipcRenderer.invoke('collection:latestAppraisal', collectionId),
    saveAppraisal: (input) => ipcRenderer.invoke('collection:saveAppraisal', input),
    removeAppraisal: (id) => ipcRenderer.invoke('collection:removeAppraisal', id),
    list: () => ipcRenderer.invoke('collection:list'),
    get: (id) => ipcRenderer.invoke('collection:get', id),
    create: (input: CollectionInput) => ipcRenderer.invoke('collection:create', input),
    update: (id, input) => ipcRenderer.invoke('collection:update', id, input),
    remove: (id) => ipcRenderer.invoke('collection:remove', id)
  },
  research: {
    list: () => ipcRenderer.invoke('research:list'),
    get: (id) => ipcRenderer.invoke('research:get', id),
    create: (input: ResearchInput) => ipcRenderer.invoke('research:create', input),
    update: (id, input) => ipcRenderer.invoke('research:update', id, input),
    remove: (id) => ipcRenderer.invoke('research:remove', id),
    markAsPurchased: (id, purchase) =>
      ipcRenderer.invoke('research:markAsPurchased', id, purchase),
    setImageFromUrl: (id, url) => ipcRenderer.invoke('research:setImageFromUrl', id, url),
    listImages: (researchId) => ipcRenderer.invoke('research:listImages', researchId),
    addImageData: (researchId, data, mimeType, caption) =>
      ipcRenderer.invoke('research:addImageData', researchId, data, mimeType, caption ?? null),
    addImageUrl: (researchId, url, caption) =>
      ipcRenderer.invoke('research:addImageUrl', researchId, url, caption ?? null),
    removeImage: (imageId) => ipcRenderer.invoke('research:removeImage', imageId),
    setImagesFromUrls: (researchId, urls) =>
      ipcRenderer.invoke('research:setImagesFromUrls', researchId, urls),
    fetchListingMeta: (url) => ipcRenderer.invoke('research:fetchListingMeta', url)
  }
}

contextBridge.exposeInMainWorld('tessera', api)

declare global {
  interface Window {
    tessera: TesseraApi
  }
}

export type { CollectionItem, ResearchItem }
