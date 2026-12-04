import JSZip from 'jszip';
import type { AndroidSourceFile } from '../../types/reader';
import { BUILD_AND_MANIFEST_FILES } from './buildAndManifest';
import { DATA_AND_PARSER_FILES } from './dataAndParsers';
import { TTS_AND_SERVICE_FILES } from './ttsAndService';
import { COMPOSE_UI_FILES } from './composeUi';

export const ANDROID_PROJECT_FILES: AndroidSourceFile[] = [
  ...BUILD_AND_MANIFEST_FILES,
  ...DATA_AND_PARSER_FILES,
  ...TTS_AND_SERVICE_FILES,
  ...COMPOSE_UI_FILES,
];

export async function downloadAndroidProjectZip(): Promise<void> {
  const zip = new JSZip();
  const root = zip.folder('MoShengReader');
  if (!root) return;

  for (const file of ANDROID_PROJECT_FILES) {
    root.file(file.path, file.content);
  }

  root.file(
    'app/proguard-rules.pro',
    `# Keep Room & OkHttp & Media3 models
-keep class com.mosheng.reader.data.db.** { *; }
-dontwarn okhttp3.**
-dontwarn okio.**
`
  );

  root.file(
    'app/src/main/java/com/mosheng/reader/MoShengApplication.kt',
    `package com.mosheng.reader

import android.app.Application

class MoShengApplication : Application()
`
  );

  const blob = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'MoShengReader-Android-Project.zip';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
