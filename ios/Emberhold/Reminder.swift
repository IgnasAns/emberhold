import Foundation
import UserNotifications

/// "Your crew filled the till", the iPhone half of android/.../Reminder.java: off until the player switches it on.
/// Leaving the game sets one note for the next day and one for three days later, opening it again takes both back.
/// Nothing repeats after that, nothing is sent anywhere, and it never comes at night.
enum Reminder {
    private static let key = "reminder"
    private static let notes: [(hours: Int, title: String, text: String)] = [
        (22, "Your crew filled the till", "Collect it, plus today's gift and three new tasks."),
        (70, "The ice is full of fish", "Your gift is still waiting at the lake."),
    ]

    static var isOn: Bool { UserDefaults.standard.bool(forKey: key) }

    static func set(_ on: Bool, answer: @escaping (Bool) -> Void) {
        UserDefaults.standard.set(on, forKey: key)
        if !on { cancel(); return }
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound]) { yes, _ in
            DispatchQueue.main.async {
                UserDefaults.standard.set(yes, forKey: key)
                answer(yes)
            }
        }
    }

    /// The player leaves: plan the notes.
    static func plan() {
        if !isOn { return }
        let day = Calendar.current
        for (i, note) in notes.enumerated() {
            var at = Date().addingTimeInterval(Double(note.hours) * 3600)
            let hour = day.component(.hour, from: at)
            if hour >= 21 { at = at.addingTimeInterval(86_400) }
            if hour < 10 || hour >= 21 { at = day.date(bySettingHour: 10, minute: 0, second: 0, of: at) ?? at }
            let words = UNMutableNotificationContent()
            words.title = note.title
            words.body = note.text
            words.sound = .default
            let when = UNCalendarNotificationTrigger(dateMatching: day.dateComponents([.year, .month, .day, .hour, .minute], from: at), repeats: false)
            UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: "crew\(i)", content: words, trigger: when))
        }
    }

    /// The player is back: nothing to remind of.
    static func cancel() {
        let ids = notes.indices.map { "crew\($0)" }
        UNUserNotificationCenter.current().removePendingNotificationRequests(withIdentifiers: ids)
        UNUserNotificationCenter.current().removeDeliveredNotifications(withIdentifiers: ids)
    }
}
