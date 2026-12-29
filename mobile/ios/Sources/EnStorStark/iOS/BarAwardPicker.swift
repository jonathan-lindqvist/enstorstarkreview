import SwiftUI
import EnStorStarkModel

/// Chooses the winner of a category among the published reviews.
struct BarAwardPicker: View {
    let key: String
    @Environment(AppModel.self) var app
    @Environment(\.dismiss) var dismiss
    @State var search = ""

    /// The category as it is now: a conflict reads it again.
    var award: BarAward? { app.awards.list.value?.first { $0.key == key } }

    var body: some View {
        let model = app.awards
        NavigationStack {
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 14) {
                    if let description = award?.description {
                        Text(description).font(Theme.body(15)).foregroundStyle(Theme.secondary)
                    }
                    Text("Sök bland publicerade recensioner").font(Theme.body(14, .semibold)).foregroundStyle(.white)
                        .accessibilityHidden(true)
                    ThemedTextField(placeholder: "Barnamn eller adress", text: $search, icon: "magnifyingglass")
                        .autocorrectionDisabled()
                        .accessibilityLabel(Text("Sök bland publicerade recensioner"))
                    if let error = model.errors[key] {
                        ErrorCard(message: error)
                    }
                    results
                }
                .padding(.horizontal, 16)
                .padding(.bottom, 24)
            }
            .pageBackground()
            .scrollDismissesKeyboard(.interactively)
            .navigationTitle(award?.label ?? "")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Stäng", systemImage: "xmark") { dismiss() }
                }
            }
        }
        .preferredColorScheme(.dark)
        .onChange(of: search) {
            if search.count > ReviewListModel.maxSearchLength { search = String(search.prefix(ReviewListModel.maxSearchLength)) }
        }
        .onChange(of: app.session.isSignedIn) { _, isSignedIn in
            if !isSignedIn { dismiss() }
        }
        .onChange(of: model.errors[key]) { _, error in
            if let error { AccessibilityNotification.Announcement(error).post() }
        }
        .task { await model.reviews.load() }
    }

    @ViewBuilder var results: some View {
        let model = app.awards
        let reviews = model.candidates(search)
        if model.reviews.value == nil {
            if model.reviews.errorMessage != nil {
                ErrorCard(message: "Kunde inte hämta recensionerna.") { await model.reviews.load() }
            } else {
                HStack(spacing: 10) {
                    ProgressView().tint(Theme.amber)
                    Text("Hämtar recensioner…").font(Theme.body(14)).foregroundStyle(Theme.secondary)
                }
                .padding(.top, 20)
            }
        } else if reviews.isEmpty {
            Text("Inga publicerade recensioner matchar sökningen.").font(Theme.body(14)).foregroundStyle(Theme.secondary)
        } else {
            ForEach(reviews, id: \.id) { row($0) }
        }
    }

    func row(_ review: Review) -> some View {
        let isWinner = review.id == award?.winner?.id
        return Button {
            Task {
                if await app.awards.choose(review.id, for: key) { dismiss() }
            }
        } label: {
            HStack(spacing: 14) {
                ReviewPhoto(image: review.image)
                    .frame(width: 64, height: 64)
                    .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                VStack(alignment: .leading, spacing: 3) {
                    Text(review.title).font(Theme.body(16, .bold)).foregroundStyle(.white).lineLimit(2)
                    Text(review.location).font(Theme.body(13)).foregroundStyle(Theme.secondary).lineLimit(1)
                }
                .multilineTextAlignment(.leading)
                Spacer(minLength: 0)
                Text(isWinner ? "Vald bar" : "Välj")
                    .font(Theme.label(13))
                    .foregroundStyle(isWinner ? Theme.amber : .black)
                    .padding(.horizontal, 12)
                    .frame(height: 30)
                    .background(isWinner ? Theme.amber.opacity(0.14) : Theme.amber, in: Capsule())
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .disabled(isWinner || app.awards.savingKey != nil)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text(isWinner ? "Vald bar: \(review.title)" : "Välj \(review.title)"))
        .accessibilityValue(Text(review.location))
        .accessibilityAddTraits(.isButton)
    }
}
