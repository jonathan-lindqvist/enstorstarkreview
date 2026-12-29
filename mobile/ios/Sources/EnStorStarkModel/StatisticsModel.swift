import EnStorStarkAPI
import Observation

/// An area of the statistics. Each one includes the one before it.
public typealias StatisticsRegion = Operations.GetStatistics.Input.Query.RegionPayload

// The web's labels and texts (src/lib/statistics-regions.ts and /statistik).
extension StatisticsRegion {
    public static let displayOrder: [StatisticsRegion] = [.goteborg, .sverige, .varlden]

    public var label: String {
        switch self {
        case .goteborg: "Göteborg"
        case .sverige: "Sverige"
        case .varlden: "Världen"
        }
    }

    /// Which bars the area counts.
    public var note: String {
        switch self {
        case .goteborg: "Göteborg omfattar Storgöteborg. Bara barer med sparad kartposition ingår."
        case .sverige: "Bara barer med sparad kartposition ingår."
        case .varlden: "Även barer utan kartposition ingår."
        }
    }

    public var emptyMessage: String {
        switch self {
        case .goteborg, .sverige: "Inga publicerade recensioner med kartposition i området än."
        case .varlden: "Statistiken vaknar till liv när den första recensionen har publicerats."
        }
    }
}

/// The statistics per area. Every area keeps its own figures and error, so a failed load never
/// shows the figures of another area.
@MainActor @Observable public final class StatisticsModel {
    /// The chosen area. Göteborg first, like the web.
    public var region: StatisticsRegion = .goteborg

    private let loaders: [StatisticsRegion: Loader<ReviewStatistics>]

    public init(api: APIClient) {
        loaders = Dictionary(uniqueKeysWithValues: StatisticsRegion.allCases.map { region in
            (region, Loader { try await api.statistics(region: region) })
        })
    }

    /// The chosen area's figures.
    public var current: Loader<ReviewStatistics> { loaders[region]! }

    /// After a published review changed: loads the chosen area again. The others load when they
    /// are chosen.
    public func reload() async {
        let current = current
        for loader in loaders.values where loader !== current { loader.clear() }
        await current.load()
    }
}
