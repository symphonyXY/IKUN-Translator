"""Verify CN/EN core offline font warmup and bootstrap lazy PDF imports."""
import asyncio
from pathlib import Path
import sys
import tempfile
import types
import unittest

BACKEND = Path(__file__).resolve().parents[1] / 'resources' / 'backend'
if str(BACKEND) not in sys.path:
    sys.path.insert(0, str(BACKEND))

import offline_assets  # noqa: E402


class OfflineAssetsCoreTests(unittest.TestCase):
    def test_core_font_list_covers_cn_and_en_and_excludes_jp_kr_tw_hk(self):
        self.assertIn('SourceHanSerifCN-Regular.ttf', offline_assets.CORE_OFFLINE_FONTS)
        self.assertIn('SourceHanSansCN-Regular.ttf', offline_assets.CORE_OFFLINE_FONTS)
        self.assertIn('LXGWWenKaiGB-Regular.1.520.ttf', offline_assets.CORE_OFFLINE_FONTS)
        self.assertIn('GoNotoKurrent-Regular.ttf', offline_assets.CORE_OFFLINE_FONTS)
        self.assertIn('NotoSans-Regular.ttf', offline_assets.CORE_OFFLINE_FONTS)
        self.assertNotIn('SourceHanSerifJP-Regular.ttf', offline_assets.CORE_OFFLINE_FONTS)
        self.assertNotIn('SourceHanSerifKR-Regular.ttf', offline_assets.CORE_OFFLINE_FONTS)
        self.assertNotIn('SourceHanSerifTW-Regular.ttf', offline_assets.CORE_OFFLINE_FONTS)
        self.assertEqual(len(offline_assets.CORE_OFFLINE_FONTS), 15)

    def test_download_all_fonts_warmup_skips_network_when_core_fonts_verified(self):
        with tempfile.TemporaryDirectory() as tmp:
            offline_root = Path(tmp)
            fonts_dir = offline_root / 'fonts'
            fonts_dir.mkdir(parents=True)
            metadata = {}
            for name in offline_assets.CORE_OFFLINE_FONTS:
                (fonts_dir / name).write_bytes(b'core-font')
                metadata[name] = {'sha3_256': 'ok'}
            # Non-core JP font is intentionally missing from offline_root.
            metadata['SourceHanSerifJP-Regular.ttf'] = {'sha3_256': 'ok'}

            network_called = []

            async def fake_download_all(client=None):
                network_called.append(True)

            mod = types.ModuleType('fake_babeldoc_assets')
            mod.EMBEDDING_FONT_METADATA = metadata
            mod.download_all_fonts_async = fake_download_all
            mod.get_cache_file_path = lambda name, sub: fonts_dir / name
            mod.verify_file = lambda path, digest: path.is_file() and digest == 'ok'

            offline_assets._patch_babeldoc_assets(mod, offline_root)
            asyncio.run(mod.download_all_fonts_async())
            self.assertEqual(network_called, [], 'Warmup must not touch network when core CN/EN fonts are intact')


if __name__ == '__main__':
    unittest.main()
