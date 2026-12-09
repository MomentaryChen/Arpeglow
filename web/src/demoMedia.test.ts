import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { DEMO_MEDIA_DIR, DEMO_MEDIA_REF, demoMediaUrl } from './demoMedia.ts';

const repo = 'example/project';

describe('demoMediaUrl', () => {
  test('指向目前分支上的示範短片資料夾', () => {
    const file = 'practice.mp4';
    assert.equal(
      demoMediaUrl(`https://github.com/${repo}`, file),
      `https://raw.githubusercontent.com/${repo}/${DEMO_MEDIA_REF}/${DEMO_MEDIA_DIR}/${file}`,
    );
  });

  test('去掉結尾的 .git', () => {
    const file = 'search.jpg';
    assert.equal(
      demoMediaUrl(`https://github.com/${repo}.git`, file),
      `https://raw.githubusercontent.com/${repo}/${DEMO_MEDIA_REF}/${DEMO_MEDIA_DIR}/${file}`,
    );
  });
});
