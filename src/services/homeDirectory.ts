/// <reference types="vite/client" />
import { request, type Directory } from "../api";
import { sampleDirectory } from "../mocks/directory";
export const useSamples = import.meta.env.VITE_HOME_DIRECTORY === "sample";
export async function loadHomeDirectory(): Promise<Directory> {
  return useSamples ? sampleDirectory : request<Directory>("public/");
}
