# CivicFix

Report civic issues with one live photo, a fresh location and a tracking ID. The citizen interface supports English, Hindi and Telugu. The package includes the compiled web app, the editable React and Express sources, and a local CLIP vision model.

## Start on your computer

Install Node.js 22 or 24 LTS and npm. Extract the ZIP. Open a terminal in the folder containing this README. Run these commands in order.

```sh
npm run setup
npm start
```

On first launch enter your own administrator email and a password with at least 12 characters and at most 72 UTF-8 bytes. The password is hidden. Type it again when asked. No shared administrator password is included. Save your credentials privately. Only citizens can reset their password by email.

Open **http://localhost:5000** on the same computer. Open **Staff portal** and select **Admin sign in** for the administrator. Select **Create an account** for a citizen. New citizen accounts cannot request administrator access. The administrator can create officer and field worker accounts under Manage users. Assign the relevant department to each staff account.

The initial install needs internet access for npm packages and a compatible MongoDB binary. The default development database runs on loopback and persists in `server/.data/mongodb`. Uploaded evidence lives in `server/uploads`. Keep both folders when updating the app. Back them up privately. Use an existing MongoDB instance by supplying MONGODB_URI in server/.env. An unreachable configured database stops startup. The app never resets an existing database. The test runner uses separate temporary databases.

## Test the workflow

1. Use a browser on localhost or an HTTPS site. On a phone, use HTTPS. An ordinary HTTP LAN address cannot reliably request camera or GPS permission.
2. Sign up, choose a language, then select Report an issue. Enter a category, title and description. Tap Get live location, then Open camera and Take photo. Retake replaces the one photo. No gallery or manual map pin is offered.
3. Confirm consent and submit. Location is read again at capture and submission. Select the tracking ID to see the report and decision. The dashboard also opens the live map, nearby GPS, tracking and community.
4. In a separate browser or private window sign in as the administrator. Open Verification Queue to check evidence and approve, request information or reject. A citizen can reply in writing from the tracking page. Use the bell, Live Activity Notices and Audit log to follow account, complaint, review, assignment, progress and community events.
5. The map uses OpenStreetMap by default. Configure a browser-restricted GOOGLE_MAPS_BROWSER_API_KEY for Google Maps. The background requires internet access. Private reports keep exact location and photo metadata accessible to the owner and authorized staff. Other citizens see an approximate pin only after approval. Avoid entering private details in the public title or description.

## Citizen dashboard and maps

- Choose **Neighbourhood updates** to follow one city or ward on this device. The dashboard shows active and resolved totals, the five most recently updated public reports and a count of reports changed since your last review. **Mark updates as seen** starts a new review period. Following an area does not require GPS.
- Use **Locate me** for a one-time browser location reading and choose a search radius between 500 metres and 15 kilometres. The list shows up to 40 nearby reports. Distances use public map points, including approximate points for protected reports. Choose **Show on map** to focus a result.
- Search your complaints by ID, title or area. Pin important items to keep them first. The saved area, last review time and pinned IDs are stored locally for the signed-in account. Remove them with **Stop following** or the pin button. Clearing site storage removes these preferences.
- Press **Ctrl+K** or **⌘K** to find a page, start a report with a category selected, or enter a CFX tracking ID. The receipt lets you copy the ID, download a QR code or share the tracking link. Opening the link requires sign-in and the usual access checks.
- On a split deployment, configure the client with VITE_API_URL ending in /api and VITE_SOCKET_URL pointing to the backend origin. Use client/vercel.json to serve the app for direct links to a report.

## Verification and limits

- The server requires a single camera-session ticket bound to the account, a decodable live JPEG, capture GPS, an unexpired submission fix, matching attachment ownership and category, and consent. Each complaint photo can be linked once. Capture tickets last ten minutes. Submission GPS expires after one minute with a 30-second clock tolerance for future timestamps.
- Geotags retain coordinates, accuracy and time in MongoDB. The default privacy option excludes GPS EXIF from the file. If privacy is turned off, the server embeds GPS EXIF and approved reports may show the photo to other signed-in users.
- Local CLIP compares the image with visual descriptions of all eleven issue categories, electronic displays and unrelated subjects. Additional checks look for screen patterns, reused images, blur, exposure, implausible travel and out-of-area coordinates. No vision API key is needed. Missing model weights or uncertain results go to a human reviewer. The default accuracy threshold is 50 metres and the capture-to-submit distance threshold is 100 metres. Missing, invalid or expired evidence requires a new reading or capture.
- AI and browser GPS cannot guarantee authenticity or 100% accuracy. Web browsers cannot attest physical camera origin or rule out spoofed coordinates. Scores are advisory, not measured probabilities. A flag is not a finding of fraud.
- Starter departments and simplified Andhra Pradesh ward boundaries are examples. Replace them with authorized local data before official use. No connection to government systems is included. Optional street lookup is off by default. Map tiles and any enabled third-party providers have their own data practices.

## Development and deployment

The ZIP already contains client/dist. To edit the frontend, install all dependencies and rebuild.

```sh
npm ci
npm ci --prefix client
npm run build
npm test
```

Use npm run dev:server and npm run dev:client in separate terminals after the first setup. The development frontend uses port 5173. Run tests from the root after server setup. Do not share server/.env, uploads or the database.

For deployment set NODE_ENV=production, a persistent MONGODB_URI, a strong random JWT_SECRET of at least 48 characters, and CLIENT_URL equal to the HTTPS origin. Serve the app, uploads, API and Socket.IO together behind HTTPS. For unattended first launch supply ADMIN_EMAIL and ADMIN_PASSWORD as temporary service secrets. Remove those two settings after provisioning. Existing accounts are never overwritten by these variables. On an older installation, retire any legacy default credentials and rotate signing secrets before opening access. No credentials or data from the uploaded .env are bundled.

## Vision model

Weights come from [Xenova/clip-vit-base-patch32](https://huggingface.co/Xenova/clip-vit-base-patch32) based on OpenAI CLIP. See server/models/CLIP-LICENSE.txt. The app verifies SHA-256 before loading the quantized vision model. The included prompt vectors were produced from the corresponding text_model_quantized.onnx and tokenizer.json. To regenerate them install tokenizers, numpy and onnxruntime in a Python environment, then run build_prompts.py from server/models with the directory containing those two files as the argument. Python is not needed to run CivicFix.

## Citizen sign-in and recovery

In server/.env or the API service settings, set GOOGLE_CLIENT_ID to the Google OAuth Web client ID. Register the exact frontend origins in Google Cloud. Configure RESEND_API_KEY and RESEND_FROM with a verified sender, or SMTP_HOST, SMTP_PORT, SMTP_USER and SMTP_PASS. Restart the API after changing its settings. For fast loading on a separately hosted frontend, set VITE_GOOGLE_CLIENT_ID to the same public OAuth Web client ID in the frontend build environment and rebuild. The official Google button then starts while the API wakes up. The API still verifies every credential and supplies the ID to installations without a build-time value. Change both IDs together if you switch clients. Never expose an OAuth client secret in the frontend. A welcome email that takes over 100 ms to send is reported as pending so delivery does not delay the session. Never put email credentials in Vite. The administrator can check whether the API has sign-in and mail configuration under **Settings**. Those indicators do not verify delivery. To confirm delivery, use a dedicated citizen test inbox for the Google welcome message and password reset code. OTPs expire after 10 minutes or five guesses. Verification grants five minutes to choose a new CivicFix password.
