import Foundation
import StoreKit
import UIKit

/// Paid items through the App Store, the iPhone half of android/.../Store.java (js/store.js is the page's half).
///
/// Every purchase is told to the page until the page answers done(token), and only then is it finished, so nothing
/// is lost; the page keeps the receipt in the same save as the goods, so nothing is paid out twice. Pearl packs are
/// also kept in a short list here and repeated on every start, in case the phone died before the save was written.
@MainActor
final class Store {
    private static let packs = ["pearls_small", "pearls_medium", "pearls_large", "pearls_huge", "pearls_giant", "pearls_whale"]
    private static let lasting = ["starter_pack", "golden_grill", "skip_videos"]
    private static let prefix = "emberhold_"                                     // App Store ids are shared by all apps of an account
    private static let keptKey = "receipts", keep = 40                           // the page remembers 200

    private unowned let page: GameViewController
    private var items: [String: Product] = [:]
    private var open: [String: Transaction] = [:]                                // told to the page, not finished yet
    private var listening: Task<Void, Never>?
    private var buying = false

    init(page: GameViewController) { self.page = page }

    /// The page is up: tell it the prices, then everything already paid for.
    func start() {
        if listening == nil {
            listening = Task { [weak self] in
                for await result in Transaction.updates { self?.tell(result) }   // approved by a parent, bought on another phone
            }
        }
        for receipt in kept() { page.say("paid", receipt) }
        Task { await load(); await check() }
    }

    private func load() async {
        if items.isEmpty, let found = try? await Product.products(for: (Self.packs + Self.lasting).map { Self.prefix + $0 }) {
            for p in found { items[String(p.id.dropFirst(Self.prefix.count))] = p }
        }
        if items.isEmpty { return }
        page.say("items", items.map { id, p in
            ["id": id, "price": p.displayPrice, "micros": NSDecimalNumber(decimal: p.price * 1_000_000).int64Value] as [String: Any]
        })
    }

    func buy(_ id: String) {
        guard !buying, let item = items[id] else { end(id, "error"); Task { await load() }; return }
        buying = true
        Task {
            defer { buying = false }
            do {
                switch try await item.purchase() {
                case .success(let result):
                    if case .verified = result { tell(result) } else { end(id, "error") }
                case .userCancelled: end(id, "cancel")
                case .pending: end(id, "wait")
                @unknown default: end(id, "error")
                }
            } catch { end(id, "error") }
        }
    }

    /// Everything the App Store says is paid for goes to the page (again).
    private func check() async {
        for await result in Transaction.unfinished { tell(result) }
        for await result in Transaction.currentEntitlements { tell(result) }
    }

    func restore() {
        for receipt in kept() { page.say("paid", receipt) }
        Task {
            do { try await AppStore.sync() } catch { end("", "error"); return }
            await check()
            end("", "restored")
        }
    }

    private func tell(_ result: VerificationResult<Transaction>) {
        guard case .verified(let t) = result, t.productID.hasPrefix(Self.prefix) else { return }
        if t.revocationDate != nil { Task { await t.finish() }; return }
        let receipt = ["id": String(t.productID.dropFirst(Self.prefix.count)), "token": String(t.originalID)]
        open[receipt["token"]!] = t
        if t.productType == .consumable { remember(receipt) }
        page.say("paid", receipt)
    }

    /// The page has the goods in its save. If finishing fails, the purchase comes up again next time.
    func done(_ token: String) {
        guard let t = open.removeValue(forKey: token) else { return }
        Task { await t.finish() }
    }

    private func end(_ id: String, _ why: String) { page.say("end", ["id": id, "why": why]) }

    private func kept() -> [[String: String]] { UserDefaults.standard.array(forKey: Self.keptKey) as? [[String: String]] ?? [] }

    private func remember(_ receipt: [String: String]) {
        let list = kept()
        if list.contains(where: { $0["token"] == receipt["token"] }) { return }
        UserDefaults.standard.set(Array((list + [receipt]).suffix(Self.keep)), forKey: Self.keptKey)
    }
}

/// Apple's own rating card; iOS decides whether it appears.
enum Review {
    static func ask(in scene: UIWindowScene?) {
        if let scene { SKStoreReviewController.requestReview(in: scene) }
    }
}
