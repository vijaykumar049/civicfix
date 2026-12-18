"""Regenerate text vectors using the Xenova CLIP ViT-B/32 quantized text model.
Run from server/models with the tokenizer and text model in the argument directory.
Used only to regenerate the bundled prompts. Python is not a runtime dependency.
"""
import json, sys
from pathlib import Path
import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer

prompts = {
    "Potholes": ["a large pothole in an asphalt road", "a hole in the middle of a paved street", "a road with potholes filled with rainwater"],
    "Damaged roads": ["damaged cracked asphalt road surface", "a broken road with eroded pavement", "a street in disrepair"],
    "Garbage accumulation": ["garbage dumped on the roadside", "a pile of litter and discarded plastic bags in a public space", "overflowing trash bins"],
    "Drainage blockages": ["a blocked drain full of litter", "an overflowing storm drain flooding the street", "a clogged sewage canal with stagnant water"],
    "Water leakage": ["a burst water pipe leaking on a street", "water gushing from a broken pipe", "a water leak flooding a sidewalk"],
    "Water supply problems": ["a public water tap and water containers", "a broken outdoor faucet", "people collecting drinking water from a tanker"],
    "Damaged streetlights": ["a broken street lamp pole", "a damaged street light", "unlit streetlights along a dark road"],
    "Public sanitation": ["a dirty public toilet", "an unsanitary outdoor waste site", "an unclean public restroom"],
    "Damaged footpaths": ["a cracked pedestrian sidewalk", "damaged walking path with missing paving stones", "broken footpath tiles"],
    "Public infrastructure damage": ["a broken public bench", "a damaged bus shelter or road sign", "a broken fence or public structure"],
    "Other civic issues": ["a public safety hazard in a street", "a municipal maintenance problem in a public area"],
    "Display": ["a computer monitor displaying a photograph", "a photograph of a smartphone screen showing a picture", "a television or laptop screen with a black bezel", "a screenshot of an app on a screen"],
    "Unrelated": ["a portrait selfie", "food and drinks on a table", "a pet cat or dog", "furniture inside a room", "a product on a desk", "a blank wall", "a drawing or a printed document", "an ordinary undamaged street in good condition"]
}
root = Path(sys.argv[1])
tokenizer = Tokenizer.from_file(str(root / 'tokenizer.json'))
settings = ort.SessionOptions()
settings.intra_op_num_threads = 2
model = ort.InferenceSession(str(root / 'text_model_quantized.onnx'), sess_options=settings)
vectors = []
for category, phrases in prompts.items():
    for phrase in phrases:
        text = 'a photo of ' + phrase
        ids = np.array([tokenizer.encode(text).ids], dtype=np.int64)
        v = model.run(None, {'input_ids': ids})[0][0]
        vectors.append(dict(category=category, text=text, vector=np.round((v / np.linalg.norm(v)).astype(float), 7).tolist()))
Path('prompts.json').write_text(json.dumps(vectors, separators=(',', ':')))

