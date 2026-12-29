import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif
import Observation
import Observation

/// The app-wide state. One instance lives for the whole app session.
@MainActor @Observable public final class AppModel {
    public let api: APIClient
    public let session: SessionModel
    public let reviewList: ReviewListModel
    public let metadata: Loader<ReviewMetadata>
    public let statistics: StatisticsModel
    public let map: Loader<ReviewMap>
    public let awards: BarAwardsModel
    public let reviewRequest: ReviewRequestModel
    public let push: PushNotificationsModel
    let unsavedReviews = UnsavedReviewStore()

    public convenience init(api: APIClient = APIClient(), pushSystem: PushSystem) {
        self.init(api: api, credentials: CredentialStore(), pushSystem: pushSystem, defaults: .standard)
    }

    /// Tests pass in-memory credentials, a fake push system, and their own defaults.
    init(api: APIClient, credentials: CredentialStore, pushSystem: PushSystem, defaults: UserDefaults) {
        self.api = api
        let session = SessionModel(api: api, store: credentials)
        self.session = session
        self.push = PushNotificationsModel(api: api, system: pushSystem, defaults: defaults) { session.username }
        self.reviewList = ReviewListModel(api: api)
        self.metadata = Loader { try await api.reviewMetadata() }
        self.statistics = StatisticsModel(api: api)
        self.map = Loader { try await api.map() }
        self.awards = BarAwardsModel(api: api)
        self.reviewRequest = ReviewRequestModel(api: api)
        session.onChange = { [weak self] in self?.sessionDidChange() }
    }

    /// Drafts appear or disappear, so reload the list. Remove cached responses, so no draft
    /// data stays on the device after a sign-out. A device with notifications registers again,
    /// for the new reviewer or anonymously.
    func sessionDidChange() {
        URLCache.shared.removeAllCachedResponses()
        if !session.isSignedIn { unsavedReviews.clear() }
        push.scheduleRefresh()
        Task { await reviewList.load() }
    }

    /// Publishes a draft and updates the list. Statistics and the map include the review
    /// on their next load.
    public func publish(slug: String) async throws -> Tagged<Review> {
        let published = try await api.publish(slug: slug)
        Task {
            await reviewList.load()
            await statistics.reload()
            await map.load()
            await awards.reload()
        }
        return published
    }

    /// Signed-in reviewers resolve at most one missing map address each time the map loads.
    public func resolveNextMapMarker() async {
        guard session.isSignedIn else { return }
        do {
            if let updated = try await api.resolveNextMapMarker() {
                map.replace(with: updated)
            }
        } catch {
            logger.info("Geocoding did not complete: \(error)")
        }
    }

    /// The rating aspects in display order, with Swedish labels. Empty until metadata loads.
    public var ratingMetrics: [RatingMetric] {
        metadata.value?.ratingMetrics ?? []
    }

    /// Swedish labels of bar attributes, in the metadata's display order. Unknown keys are left
    /// out; before metadata loads, the list is empty.
    public func attributeLabels(_ keys: [BarAttributeKey]) -> [String] {
        (metadata.value?.barAttributes ?? []).filter { keys.contains($0.key) }.map(\.label)
    }

    public func reviewDetail(slug: String, preview: Review?) -> ReviewDetailModel {
        ReviewDetailModel(api: api, slug: slug, preview: preview)
    }

    /// A form for a new draft, or for editing a review that was read with its `ETag`.
    /// Returns nil when the review metadata cannot be loaded.
    public func makeReviewForm(editing: Tagged<Review>? = nil) async -> ReviewFormModel? {
        await metadata.loadIfNeeded()
        guard let metadata = metadata.value else { return nil }
        let form = ReviewFormModel(api: api, metadata: metadata, currentUser: session.username, editing: editing,
                                   localStore: unsavedReviews)
        return form
    }

    /// Updates the lists after a create or an edit. Drafts are not in the statistics or on
    /// the map, so only a published review reloads them.
    public func didSave(_ review: Review) {
        Task {
            await reviewList.load()
            if !review.isDraft {
                await statistics.reload()
                await map.load()
                await awards.reload()
            }
        }
    }

    /// A short confirmation after a delete, for example "Ivans Pilsnerbar togs bort".
    public var deletedNotice: String?

    /// Drops a deleted review from the list at once, then reloads everything that showed it.
    public func didDelete(slug: String, title: String) {
        reviewList.remove(slug: slug)
        deletedNotice = "\(title) togs bort"
        Task {
            await reviewList.load()
            await statistics.reload()
            await map.load()
            await awards.reload()
        }
    }

    /// The nearby comparison for the barhop rating. An edit leaves its own review out.
    public func makeNearbyReviews(for form: ReviewFormModel) -> NearbyReviewsModel {
        NearbyReviewsModel(api: api, excluding: form.editedSlug)
    }

    /// The venue search in the wizard's bar step.
    public func makeVenueSearch() -> VenueSearchModel {
        VenueSearchModel(api: api)
    }

    public func historyLoader(slug: String) -> Loader<ReviewHistory> {
        let api = api
        return Loader { try await api.reviewHistory(slug: slug) }
    }
}
