import Foundation

enum PresenceStatus: String, Codable, CaseIterable {
    case online, idle, dnd, invisible

    var label: String {
        switch self {
        case .online: "Disponível"
        case .idle: "Ausente"
        case .dnd: "Não perturbe"
        case .invisible: "Invisível"
        }
    }
}

struct User: Codable, Identifiable, Hashable {
    let id: String
    let email: String
    let name: String
    let avatarUrl: String?
    let isBot: Bool
    let status: PresenceStatus
    let statusText: String
    let melody: Int?

    enum CodingKeys: String, CodingKey { case id, email, name, avatarUrl, isBot, status, statusText, melody }

    init(from decoder: Decoder) throws {
        let values = try decoder.container(keyedBy: CodingKeys.self)
        id = try values.decode(String.self, forKey: .id)
        email = (try? values.decode(String.self, forKey: .email)) ?? ""
        name = try values.decode(String.self, forKey: .name)
        avatarUrl = try? values.decodeIfPresent(String.self, forKey: .avatarUrl)
        isBot = (try? values.decode(Bool.self, forKey: .isBot)) ?? false
        status = (try? values.decode(PresenceStatus.self, forKey: .status)) ?? .online
        statusText = (try? values.decode(String.self, forKey: .statusText)) ?? ""
        melody = try? values.decodeIfPresent(Int.self, forKey: .melody)
    }
}

enum ChannelKind: String, Codable {
    case text, voice
}

struct Channel: Codable, Identifiable, Hashable {
    let id: String
    let name: String
    let kind: ChannelKind
    let position: Int
    let userLimit: Int?
}

struct Attachment: Codable, Identifiable, Hashable {
    let id: String
    let url: String
    let name: String
    let mime: String
    let size: Int
    let width: Int?
    let height: Int?

    var isImage: Bool { mime.hasPrefix("image/") }
}

struct Reaction: Codable, Hashable {
    let emoji: String
    let userIds: [String]
}

struct ReplyPreview: Codable, Hashable {
    let id: String
    let author: User
    let content: String
}

struct CardSummary: Decodable, Hashable {
    let kind: String
    let title: String?

    enum CodingKeys: String, CodingKey { case kind, title, track, current }
    enum TrackKeys: String, CodingKey { case title }

    init(from decoder: Decoder) throws {
        let values = try decoder.container(keyedBy: CodingKeys.self)
        kind = try values.decode(String.self, forKey: .kind)
        let direct = try? values.decode(String.self, forKey: .title)
        let track = try? values.nestedContainer(keyedBy: TrackKeys.self, forKey: .track).decode(String.self, forKey: .title)
        let current = try? values.nestedContainer(keyedBy: TrackKeys.self, forKey: .current).decode(String.self, forKey: .title)
        title = direct ?? track ?? current
    }
}

struct Message: Decodable, Identifiable, Hashable {
    let id: String
    let channelId: String
    let author: User
    let content: String
    let attachments: [Attachment]
    let card: CardSummary?
    let createdAt: Date
    let editedAt: Date?
    let replyTo: ReplyPreview?
    let reactions: [Reaction]

    enum CodingKeys: String, CodingKey { case id, channelId, author, content, attachments, card, createdAt, editedAt, replyTo, reactions }

    init(from decoder: Decoder) throws {
        let values = try decoder.container(keyedBy: CodingKeys.self)
        id = try values.decode(String.self, forKey: .id)
        channelId = try values.decode(String.self, forKey: .channelId)
        author = try values.decode(User.self, forKey: .author)
        content = (try? values.decode(String.self, forKey: .content)) ?? ""
        attachments = (try? values.decode([Attachment].self, forKey: .attachments)) ?? []
        card = try? values.decodeIfPresent(CardSummary.self, forKey: .card)
        createdAt = ServerDate.parse(try? values.decode(String.self, forKey: .createdAt)) ?? Date()
        editedAt = ServerDate.parse(try? values.decodeIfPresent(String.self, forKey: .editedAt))
        replyTo = try? values.decodeIfPresent(ReplyPreview.self, forKey: .replyTo)
        reactions = (try? values.decode([Reaction].self, forKey: .reactions)) ?? []
    }
}

struct Sound: Decodable, Identifiable, Hashable {
    let id: String
    let name: String
    let emoji: String
    let volume: Double
    let durationMs: Double
    let mime: String

    enum CodingKeys: String, CodingKey { case id, name, emoji, volume, durationMs, mime }

    init(from decoder: Decoder) throws {
        let values = try decoder.container(keyedBy: CodingKeys.self)
        id = try values.decode(String.self, forKey: .id)
        name = try values.decode(String.self, forKey: .name)
        emoji = (try? values.decode(String.self, forKey: .emoji)) ?? "🔊"
        volume = (try? values.decode(Double.self, forKey: .volume)) ?? 100
        durationMs = (try? values.decode(Double.self, forKey: .durationMs)) ?? 0
        mime = (try? values.decode(String.self, forKey: .mime)) ?? "audio/mpeg"
    }
}

struct VoiceParticipant: Codable, Hashable {
    let userId: String
    let channelId: String
    let muted: Bool
    let deafened: Bool
    let camera: Bool
    let screen: Bool
}

enum ServerDate {
    private static let fractional: ISO8601DateFormatter = {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return formatter
    }()

    private static let plain = ISO8601DateFormatter()

    private static let sqlite: DateFormatter = {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.timeZone = TimeZone(secondsFromGMT: 0)
        formatter.dateFormat = "yyyy-MM-dd HH:mm:ss"
        return formatter
    }()

    static func parse(_ value: String??) -> Date? {
        guard let value = value ?? nil else { return nil }
        return fractional.date(from: value) ?? plain.date(from: value) ?? sqlite.date(from: value)
    }
}

enum ServerEvent {
    case ready(me: User, users: [User], channels: [Channel], online: [String], voice: [VoiceParticipant])
    case message(Message)
    case messageUpdated(Message)
    case messageDeleted(channelId: String, messageId: String)
    case presence(userId: String, online: Bool)
    case user(User)
    case channel(Channel)
    case channelDeleted(channelId: String)
    case voice([VoiceParticipant])
    case voiceMoved(userId: String, channelId: String, byUserId: String)
    case poke(channelId: String, byUserId: String)
    case typing(channelId: String, userId: String)
    case sound(Sound)
    case soundDeleted(soundId: String)
    case soundPlayed(soundId: String, userId: String, channelId: String)
    case unknown(String)
}

extension ServerEvent: Decodable {
    private enum Keys: String, CodingKey {
        case type, me, users, channels, online, voice, message, channelId, messageId, userId, user, channel, participants, byUserId, sound, soundId
    }

    init(from decoder: Decoder) throws {
        let values = try decoder.container(keyedBy: Keys.self)
        let type = try values.decode(String.self, forKey: .type)
        switch type {
        case "ready":
            self = .ready(
                me: try values.decode(User.self, forKey: .me),
                users: try values.decode([User].self, forKey: .users),
                channels: try values.decode([Channel].self, forKey: .channels),
                online: (try? values.decode([String].self, forKey: .online)) ?? [],
                voice: (try? values.decode([VoiceParticipant].self, forKey: .voice)) ?? []
            )
        case "message":
            self = .message(try values.decode(Message.self, forKey: .message))
        case "messageUpdated":
            self = .messageUpdated(try values.decode(Message.self, forKey: .message))
        case "messageDeleted":
            self = .messageDeleted(channelId: try values.decode(String.self, forKey: .channelId), messageId: try values.decode(String.self, forKey: .messageId))
        case "presence":
            self = .presence(userId: try values.decode(String.self, forKey: .userId), online: try values.decode(Bool.self, forKey: .online))
        case "user":
            self = .user(try values.decode(User.self, forKey: .user))
        case "channel":
            self = .channel(try values.decode(Channel.self, forKey: .channel))
        case "channelDeleted":
            self = .channelDeleted(channelId: try values.decode(String.self, forKey: .channelId))
        case "voice":
            self = .voice(try values.decode([VoiceParticipant].self, forKey: .participants))
        case "voiceMoved":
            self = .voiceMoved(userId: try values.decode(String.self, forKey: .userId), channelId: try values.decode(String.self, forKey: .channelId), byUserId: try values.decode(String.self, forKey: .byUserId))
        case "poke":
            self = .poke(channelId: try values.decode(String.self, forKey: .channelId), byUserId: try values.decode(String.self, forKey: .byUserId))
        case "typing":
            self = .typing(channelId: try values.decode(String.self, forKey: .channelId), userId: try values.decode(String.self, forKey: .userId))
        case "sound":
            self = .sound(try values.decode(Sound.self, forKey: .sound))
        case "soundDeleted":
            self = .soundDeleted(soundId: try values.decode(String.self, forKey: .soundId))
        case "soundPlayed":
            self = .soundPlayed(soundId: try values.decode(String.self, forKey: .soundId), userId: try values.decode(String.self, forKey: .userId), channelId: try values.decode(String.self, forKey: .channelId))
        default:
            self = .unknown(type)
        }
    }
}

struct VoiceStatePayload: Encodable {
    let type = "voiceState"
    let channelId: String?
    let muted: Bool
    let deafened: Bool
    let camera: Bool
    let screen: Bool
}

struct TypingPayload: Encodable {
    let type = "typing"
    let channelId: String
}
