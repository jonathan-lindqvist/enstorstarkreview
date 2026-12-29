import Foundation
import Testing
@testable import EnStorStarkModel

@MainActor @Suite struct StatisticsRegionTests {
    let transport = FakeTransport()

    func model() -> StatisticsModel {
        transport.respond(to: "getStatistics", with: .json(Fixture.data("statistics")))
        return StatisticsModel(api: .fake(transport))
    }

    /// The `region` of every statistics request, in order.
    var requestedRegions: [String?] {
        transport.sent("getStatistics").map { sent in
            URLComponents(string: sent.request.path ?? "")?.queryItems?.first { $0.name == "region" }?.value
        }
    }

    /// The web's order, labels and texts (src/lib/statistics-regions.ts, /statistik).
    @Test func regionsAreTheWebsRegions() {
        #expect(StatisticsRegion.displayOrder.map(\.label) == ["Göteborg", "Sverige", "Världen"])
        #expect(StatisticsRegion.goteborg.note == "Göteborg omfattar Storgöteborg. Bara barer med sparad kartposition ingår.")
        #expect(StatisticsRegion.sverige.note == "Bara barer med sparad kartposition ingår.")
        #expect(StatisticsRegion.varlden.note == "Även barer utan kartposition ingår.")
        #expect(StatisticsRegion.goteborg.emptyMessage == "Inga publicerade recensioner med kartposition i området än.")
        #expect(StatisticsRegion.sverige.emptyMessage == "Inga publicerade recensioner med kartposition i området än.")
        #expect(StatisticsRegion.varlden.emptyMessage == "Statistiken vaknar till liv när den första recensionen har publicerats.")
    }

    @Test func startsWithGoteborgLikeTheWeb() async {
        let model = model()
        await model.current.loadIfNeeded()
        #expect(model.region == .goteborg)
        #expect(requestedRegions == ["goteborg"])
        #expect(model.current.value != nil)
    }

    @Test func aRegionLoadsOnceAndIsKept() async {
        let model = model()
        await model.current.loadIfNeeded()
        model.region = .sverige
        #expect(model.current.value == nil)
        await model.current.loadIfNeeded()
        model.region = .goteborg
        await model.current.loadIfNeeded()
        #expect(requestedRegions == ["goteborg", "sverige"])
        #expect(model.current.value != nil)
    }

    /// The figures of another area must never stand in for the chosen one.
    @Test func aFailedRegionShowsItsErrorAndNoOtherFigures() async {
        let model = model()
        await model.current.loadIfNeeded()
        transport.respond(to: "getStatistics", with: .problem(status: .serviceUnavailable, code: "service_unavailable", detail: "Försök senare."))
        model.region = .varlden
        await model.current.loadIfNeeded()
        #expect(model.current.value == nil)
        #expect(model.current.errorMessage == "Försök senare.")
        model.region = .goteborg
        #expect(model.current.errorMessage == nil)
        #expect(model.current.value != nil)
    }

    /// A published, edited or deleted review can change every area: reload the one on screen
    /// and drop the others, which load again when they are chosen.
    @Test func aReloadDropsTheOtherRegions() async {
        let model = model()
        await model.current.loadIfNeeded()
        model.region = .sverige
        await model.current.loadIfNeeded()
        await model.reload()
        #expect(requestedRegions == ["goteborg", "sverige", "sverige"])
        model.region = .goteborg
        #expect(model.current.value == nil)
        await model.current.loadIfNeeded()
        #expect(requestedRegions.last == "goteborg")
        #expect(requestedRegions.count == 4)
    }
}
