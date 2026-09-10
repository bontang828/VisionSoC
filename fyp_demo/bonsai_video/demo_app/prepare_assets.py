"""Developer utility: read existing movie/scene metadata and extract 20 stills.

Requires PyAV and Pillow only to regenerate assets; never needed to run the app.
Never renders scenes or writes to the original movie.
"""
import hashlib
import json
from fractions import Fraction
from pathlib import Path

import av

APP = Path(__file__).resolve().parent
SOURCE = APP.parent
SCENES = [
    ('Introducing BONSAI', 'A 2D RISC-V vision processor.', 'Introduction'),
    ('Live FPGA demo', 'Real prototype footage running an optical-flow kernel.', 'Introduction'),
    ('From image to computation', 'The image that drives the processing walkthrough.', 'Introduction'),
    ('Why near-sensor processing?', 'On-sensor, near-sensor and conventional processing compared.', 'Introduction'),
    ('Architecture contribution', 'The BONSAI processor architecture.', 'Contributions'),
    ('FPGA prototype', 'The hardware implementation and prototype.', 'Contributions'),
    ('Evaluation', 'The evaluation contribution.', 'Contributions'),
    ('Related RISC-V designs', 'BONSAI in relation to similar RISC-V extensions.', 'Contributions'),
    ('How does it work?', 'Transition into the architecture walkthrough.', 'Architecture'),
    ('SoC dataflow', 'From the sensor through BONSAI to the host CPU.', 'Architecture'),
    ('RISC-V programmability', 'Instructions, compute lanes and the memory register file.', 'Architecture'),
    ('Row & column processing', 'Processing image data along both dimensions.', 'Architecture'),
    ('Heterogeneous processing', 'Different operations across the processor.', 'Architecture'),
    ('Expanding the registers', 'A closer look at the register organization.', 'Scaling'),
    ('Back to the processor', 'Collapsing the register view into the architecture.', 'Scaling'),
    ('Scaling the design', 'Scaling the processor organization.', 'Scaling'),
    ('Scaling compute', 'Expanding the compute resources.', 'Scaling'),
    ('Linear scaling', 'The scaling behavior of the design.', 'Scaling'),
    ('Summary', 'Key ideas and the final three-way comparison.', 'Wrap-up'),
    ('Closing', 'The final BONSAI title card.', 'Wrap-up'),
]


def main():
    video = SOURCE / 'bonsai_demo.mp4'
    paths = [Path(line[6:-1]) for line in (SOURCE / 'concat_list.txt').read_text().splitlines() if line.startswith("file '")]
    assert len(paths) == len(SCENES)
    (APP / 'assets').mkdir(exist_ok=True)
    chapters, elapsed = [], Fraction(0)
    with av.open(str(video)) as movie:
        stream = movie.streams.video[0]
        duration = float(stream.duration * stream.time_base)
        for i, (path, (title, description, group)) in enumerate(zip(paths, SCENES)):
            with av.open(str(path)) as scene:
                length = scene.streams.video[0].duration * scene.streams.video[0].time_base
            start, end = float(elapsed), float(elapsed + length)
            target = start + float(length) * 0.6
            movie.seek(int(target / stream.time_base), stream=stream, backward=True)
            for frame in movie.decode(stream):
                if float(frame.pts * stream.time_base) >= target:
                    still = frame.to_image()
                    still.thumbnail((480, 270))
                    still.save(APP / 'assets' / f'{i + 1:02}.jpg', quality=85)
                    break
            chapters.append(dict(id=f's{i+1:02}', title=title, description=description, group=group,
                                 start=round(start, 6), end=round(end, 6), thumbnail=f'assets/{i+1:02}.jpg', scene=path.stem))
            elapsed += length
    assert abs(float(elapsed) - duration) < 0.02, 'Source scene durations do not match the final movie.'
    data = dict(title='BONSAI', video='../bonsai_demo.mp4', duration=duration,
                sha256=hashlib.sha256(video.read_bytes()).hexdigest(), chapters=chapters)
    (APP / 'chapters.js').write_text('window.BONSAI = ' + json.dumps(data, indent=2) + ';\n', encoding='utf-8', newline='\n')
    print(f'Prepared {len(chapters)} chapters, {duration:.3f}s; original SHA256 {data["sha256"]}')


if __name__ == '__main__':
    main()
