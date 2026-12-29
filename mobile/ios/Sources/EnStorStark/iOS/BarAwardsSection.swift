import SwiftUI
import EnStorStarkModel

/// Utmärkelser at the top of Statistik: the winners as photo cards, then the open categories.
struct BarAwardsSection: View {
    @Environment(AppModel.self) var app
    @State var showsOpen = false

    var body: some View {
        let model = app.awards
        VStack(alignment: .leading, spacing: 12) {
            SectionTitle(text: "Utmärkelser")
            Text("Recensenterna lyfter fram barer som sticker ut, från pris till stämning.")
                .font(Theme.body(14)).foregroundStyle(Theme.secondary)
                .fixedSize(horizontal: false, vertical: true)
            if let errorMessage = model.list.errorMessage {
                ErrorCard(message: errorMessage) { await model.list.load() }
            }
            if !model.assigned.isEmpty { winners(model.assigned) }
            if !model.open.isEmpty { openCategories(model.open) }
            if model.list.value == nil, model.list.errorMessage == nil {
                ProgressView().tint(Theme.amber).frame(maxWidth: .infinity).padding(.vertical, 24)
            }
        }
        .task {
            await model.list.loadIfNeeded()
            await model.reviews.loadIfNeeded()
        }
    }

    func winners(_ awards: [BarAward]) -> some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(alignment: .top, spacing: 12) {
                ForEach(awards) { award in
                    if let winner = award.winner {
                        BarAwardCard(award: award, winner: winner, review: app.awards.review(of: winner))
                    }
                }
            }
            .padding(.horizontal, 14)
        }
        .padding(.horizontal, -14)
        .accessibilityIdentifier("awards.assigned")
    }

    func openCategories(_ awards: [BarAward]) -> some View {
        DisclosureGroup(isExpanded: $showsOpen.animation(.snappy)) {
            VStack(alignment: .leading, spacing: 14) {
                ForEach(awards) { award in
                    BarAwardHeading(award: award)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.top, 14)
        } label: {
            Text("Öppna kategorier").font(Theme.body(15, .semibold)).foregroundStyle(.white)
        }
        .tint(Theme.amber)
        .padding(16)
        .cardBackground(22)
        .accessibilityIdentifier("awards.open")
    }
}

/// A category's name and what it recognises.
struct BarAwardHeading: View {
    let award: BarAward

    var body: some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(award.label).font(Theme.body(15, .bold)).foregroundStyle(.white)
            if let description = award.description {
                Text(description).font(Theme.body(13)).foregroundStyle(Theme.secondary)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .accessibilityElement(children: .combine)
    }
}

/// A winner: its photo and name, linking to the review, over the category.
struct BarAwardCard: View {
    let award: BarAward
    let winner: BarAward.Winner
    /// For the photo; a placeholder shows without it.
    let review: Review?
    static let width: CGFloat = 250

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            NavigationLink(value: Route.review(slug: winner.slug, preview: review)) {
                ZStack(alignment: .bottomLeading) {
                    if let review { ReviewPhoto(image: review.image) } else { PhotoPlaceholder() }
                    LinearGradient(colors: [.clear, .black.opacity(0.8)], startPoint: .center, endPoint: .bottom)
                    Text(winner.title).font(Theme.title(22)).foregroundStyle(.white)
                        .lineLimit(2).minimumScaleFactor(0.8)
                        .multilineTextAlignment(.leading)
                        .padding(14)
                }
                .frame(width: Self.width, height: 180)
                .clipped()
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(Text("\(award.label): \(winner.title)"))
            .accessibilityAddTraits(.isLink)
            BarAwardHeading(award: award).padding(14)
        }
        .frame(width: Self.width, alignment: .topLeading)
        .frame(maxHeight: .infinity, alignment: .top)
        .cardBackground(22)
        .clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
    }
}

/// The award labels in the corner of a feed card.
struct BarAwardLabels: View {
    let badges: BarAwardBadges

    init(labels: [String]) { badges = BarAwardBadges(labels: labels) }

    var body: some View {
        VStack(alignment: .leading, spacing: 5) {
            ForEach(badges.visible, id: \.self) { capsule($0) }
            if let more = badges.more {
                capsule(more).accessibilityLabel(Text(badges.hidden))
            }
        }
    }

    func capsule(_ text: String) -> some View {
        Text(verbatim: text)
            .font(.system(size: 12, weight: .bold))
            .foregroundStyle(.black)
            .lineLimit(1)
            .padding(.horizontal, 10)
            .frame(height: 26)
            .background(Theme.foam, in: Capsule())
    }
}
