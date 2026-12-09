# Install Source Trace on your iPhone with Xcode

You need a Mac with Xcode, an Apple Account, a USB cable, and an iPhone running iOS 16 or later. Use a version of Xcode that supports the iOS version on your phone. The same steps work on an iPad running iPadOS 16 or later. A free Apple Account is enough for installation on your own device.

1. On your Mac, download and unzip the project. In the extracted `SourceTrace-Xcode` folder, open `ios/SourceTrace.xcodeproj`. Keep the `ios` and `web` folders together as extracted. [Download SourceTrace-Xcode.zip](https://github.com/dev1niscool/OSINT-Search/releases/download/xcode-1.4.1/SourceTrace-Xcode.zip)
2. In **Xcode → Settings → Apple Accounts** (**Accounts** in older versions), add your Apple Account.
3. Click the blue **SourceTrace** project in the navigator, then **SourceTrace** under **Targets**. In **Signing & Capabilities**, enable **Automatically manage signing** and choose your **Team**. For a free account, choose your **Personal Team**. If Xcode says it can’t register the bundle identifier, replace **Bundle Identifier** with a unique value such as `com.yourname.sourcetrace`, substituting your own name or handle.
4. Connect and unlock your iPhone. If prompted, tap **Trust** on the phone and enter its passcode. In the Xcode toolbar, select the **SourceTrace** scheme and choose your iPhone by name as the run destination.
5. If Xcode asks for Developer Mode, open **Settings → Privacy & Security → Developer Mode** on your iPhone. Turn it on, restart the phone, then confirm when prompted.
6. In Xcode, choose **Product → Run** (⌘R). Xcode builds, signs, and installs the app. If the phone asks you to trust the developer, open **Settings → General → VPN & Device Management**, select your developer account, and follow the prompts. You can then open **Source Trace** from your Home Screen.

**Renewing a free install.** Personal Team provisioning profiles expire after seven days. To renew, connect your phone and run the project again with the same team and bundle identifier.

**Trying it on a simulator.** Open the project, select the **SourceTrace** scheme, choose an iPhone simulator as the run destination, and press ⌘R. Simulator runs do not require device signing or Developer Mode.
