# NAKS Sales App v1.6.0

## Notifications and announcements
- Notification bell and Notifications page now receive live Supabase Realtime updates.
- Stock allocation creates a notification for the recipient.
- Receipt requests notify the branch manager; approval/rejection notifies the requester. Existing transfer notification triggers remain active.
- Admins, Managers and Team Leaders have a Messaging Centre with audience selection. Admins can target roles across all or selected branches; Managers can target Team Leaders and Sales Agents in their own branches; Team Leaders can target Sales Agents in their own clusters.
- A notification's 24-hour expiry begins when it is marked as read.

## Stock allocation and receiving
- Managers allocate only to Team Leaders assigned to their own branch clusters.
- Team Leaders allocate only to active Sales Agents assigned to their own clusters. Sales Agents cannot allocate stock. Admins retain authorized allocation capability.
- Purchase price is optional in the receiving form and can be left blank.

## Navigation, responsiveness and synchronization
- Android/WebView browser back navigation now returns through previously visited app pages using the platform navigation/back action.
- Realtime updates refresh the workspace after stock, transfer, receipt and notification changes, with a short debounce to avoid repeated refresh bursts.
- Removed the redundant Online label beside the workspace search field.
- Light theme controls use the NAKS blue-and-gold palette.

## Build status
This is a React/Vite source ZIP for AppMint to build. The source passed TSX transpilation syntax diagnostics. A full production build and APK runtime test could not be completed in this environment because npm dependency installation timed out.
