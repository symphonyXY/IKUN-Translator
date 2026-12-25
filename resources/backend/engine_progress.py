"""Forward BabelDOC events over the existing stdout pipe, without a terminal."""
import contextlib
import json
import time

PREFIX = 'IKUN_PROGRESS '


def install():
    import pdf2zh_next.high_level as high_level

    def create_progress_handler(*args, **kwargs):
        last = [0.0, None]

        def handler(event):
            kind = event.get('type')
            if kind not in ('progress_start', 'progress_update', 'progress_end'):
                return
            stage = str(event.get('stage', '处理文档'))[:160]
            now = time.monotonic()
            if kind == 'progress_update' and stage == last[1] and now - last[0] < 0.5:
                return
            last[:] = [now, stage]
            payload = {'stage': stage}
            if isinstance(event.get('overall_progress'), (int, float)):
                payload['progress'] = max(0, min(99, event['overall_progress']))
            print(PREFIX + json.dumps(payload, ensure_ascii=False), flush=True)

        return contextlib.nullcontext(), handler

    high_level.create_progress_handler = create_progress_handler
