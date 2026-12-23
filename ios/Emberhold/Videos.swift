import AppTrackingTransparency
import GoogleMobileAds
import UIKit
import UserMessagingPlatform

/// Reward videos (Google AdMob), shown only when the player taps for one: the iPhone half of android/.../Videos.java.
/// Until the first tap no ad code runs. The tap brings up Google's consent question where the law asks for one and
/// Apple's tracking question, then the video. From then on the next video is fetched ahead, so it starts at once.
@MainActor
final class Videos: NSObject, FullScreenContentDelegate {
    private static let used = "videos.used"
    // how long a tap waits (the first video also starts the ad service); ads go stale after an hour
    private static let first: UInt64 = 25_000_000_000, wait: UInt64 = 12_000_000_000, fresh: TimeInterval = 50 * 60

    private unowned let page: GameViewController
    private var ad: RewardedAd?
    private var loadedAt = Date.distantPast
    private var asked = false, started = false, loading = false, wanted = false, showing = false, earned = false
    private var late: Task<Void, Never>?

    init(page: GameViewController) { self.page = page }

    /// Players who have used videos before get the next one ready quietly.
    func start() {
        if UserDefaults.standard.bool(forKey: Self.used), !asked { Task { await ask(mayShowForm: false) } }
    }

    func show() {
        if showing { return }
        wanted = true
        UserDefaults.standard.set(true, forKey: Self.used)
        if ad != nil, Date().timeIntervalSince(loadedAt) < Self.fresh { play(); return }
        ad = nil
        if asked, ConsentInformation.shared.canRequestAds { load() } else { Task { await ask(mayShowForm: true) } }
    }

    private func ask(mayShowForm: Bool) async {
        asked = true
        do {
            try await ConsentInformation.shared.requestConsentInfoUpdate(with: RequestParameters())
            if mayShowForm { try await ConsentForm.loadAndPresentIfRequired(from: page) }
        } catch { print("consent: \(error.localizedDescription)") }
        page.adChoices(ConsentInformation.shared.privacyOptionsRequirementStatus == .required)
        guard ConsentInformation.shared.canRequestAds else { asked = false; answer("failed"); return }   // ask again at the next tap
        if mayShowForm, ATTrackingManager.trackingAuthorizationStatus == .notDetermined { _ = await ATTrackingManager.requestTrackingAuthorization() }
        load()
    }

    private func load() {
        if wanted {
            late?.cancel()
            let time = started ? Self.wait : Self.first
            late = Task { try? await Task.sleep(nanoseconds: time); if !Task.isCancelled { answer("failed") } }
        }
        if loading { return }
        if !started {
            started = true
            MobileAds.shared.requestConfiguration.maxAdContentRating = .parentalGuidance
            MobileAds.shared.start(completionHandler: nil)
        }
        loading = true
        let unit = Bundle.main.object(forInfoDictionaryKey: "RewardedVideo") as? String ?? ""
        RewardedAd.load(with: unit, request: Request()) { [weak self] ad, error in
            Task { @MainActor in self?.loaded(ad, error) }
        }
    }

    private func loaded(_ new: RewardedAd?, _ error: Error?) {
        loading = false
        guard let new else { print("video: \(error?.localizedDescription ?? "none")"); answer("failed"); return }
        ad = new
        loadedAt = Date()
        if wanted { play() }
    }

    private func play() {
        guard let now = ad else { return }
        late?.cancel()
        showing = true
        earned = false
        now.fullScreenContentDelegate = self
        now.present(from: page) { [weak self] in self?.earned = true }
    }

    func adDidDismissFullScreenContent(_ ad: FullScreenPresentingAd) {
        self.ad = nil
        showing = false
        answer(earned ? "done" : "closed")
        load()
    }

    func ad(_ ad: FullScreenPresentingAd, didFailToPresentFullScreenContentWithError error: Error) {
        self.ad = nil
        showing = false
        print("video: \(error.localizedDescription)")
        answer("failed")
    }

    private func answer(_ result: String) {
        late?.cancel()
        if !wanted { return }
        wanted = false
        page.say("video", result)
    }

    func openChoices() { Task { try? await ConsentForm.presentPrivacyOptionsForm(from: page) } }
}
