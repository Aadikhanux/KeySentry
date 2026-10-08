# Install KeySentry Alerts in Slack

The app manifest is in `client/public/slack-app-manifest.json`. It enables incoming webhooks and requests only the `incoming-webhook` permission. The existing backend posts real detections through that webhook. No Slack bot token, public callback server, or OAuth client secret is needed for this single-workspace setup.

1. Start KeySentry with `npm run dev` from the project root.
2. Download the manifest from http://localhost:3000/slack-app-manifest.json, or open the local file and copy the JSON.
3. Open https://api.slack.com/apps, sign in, and choose **Create New App → From a manifest**.
4. Select your workspace, select the JSON format, paste the manifest, review it, and create the app.
5. In the app settings, open **Incoming Webhooks → Add New Webhook to Workspace**. Choose the alerts channel and approve installation. If your workspace requires app approval, its administrator must approve the installation.
6. Copy the generated webhook URL into KeySentry's **Monitoring settings → Slack webhook URL**, then save. Alternatively, put it in `SLACK_WEBHOOK_URL` in `server/.env` and restart the backend. A nonempty saved URL takes priority over the environment variable.
7. Add your test repository to Monitoring settings. Push a harmless synthetic credential and confirm an alert arrives in the chosen channel. The local demo scan does not send Slack messages.

The webhook URL is a credential. Keep it in local settings or the ignored environment file. Do not commit it or paste it into chat. The manifest itself contains no credentials and may be shared.

Slack app creation and channel installation must happen in your Slack account. Preparing the manifest does not create an installed app or generate a webhook URL automatically.

Official documentation:
- https://docs.slack.dev/reference/app-manifest/
- https://docs.slack.dev/messaging/sending-messages-using-incoming-webhooks/
