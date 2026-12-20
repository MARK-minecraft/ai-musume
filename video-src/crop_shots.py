from PIL import Image
import os
base = os.path.dirname(os.path.abspath(__file__))
shots = os.path.join(base, "shots")
def crop(name, box, out):
    im = Image.open(os.path.join(shots, name))
    # box given in CSS px at 1x; image is 2x
    c = im.crop(tuple(v * 2 for v in box))
    c.save(os.path.join(shots, out))
    print(out, c.size)

crop("detail.png", (310, 207, 1290, 793), "detail-dialog.png")
crop("creator.png", (420, 140, 1180, 1348), "creator-dialog.png")
crop("edit.png", (422, 68, 1178, 1010), "edit-dialog.png")
crop("review-tall.png", (322, 956, 1280, 1822), "review-card.png")

