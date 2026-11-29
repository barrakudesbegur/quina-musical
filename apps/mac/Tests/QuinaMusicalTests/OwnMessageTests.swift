// Swift's own message when the supervisor can't start: a package Node can't find (a checkout with no node_modules,
// the first verify's fresh clone) names the cause, not only «L'app ho torna a provar sola».
import Foundation
import Testing
@testable import QuinaMusical

@Suite struct OwnMessages {
  /// The end of the verify run's supervisor.log (m9/home/logs/supervisor.log), as Node 26 writes it.
  let missing = """
    node:internal/modules/package_json_reader:343
      throw new ERR_MODULE_NOT_FOUND(packageName, fileURLToPath(base), null);
            ^

    Error [ERR_MODULE_NOT_FOUND]: Cannot find package '@quina/protocol' imported from /Users/x/clone/apps/mac/supervisor/server.ts
        at Object.getPackageJSONURL (node:internal/modules/package_json_reader:343:9) {
      code: 'ERR_MODULE_NOT_FOUND'
    }

    Node.js v26.13.1
    """

  @Test func aMissingPackageNamesTheCause() {
    let m = OwnMessage.supervisorExited(code: 1, logPath: "/h/logs/supervisor.log", logTail: missing)
    #expect(m == .packagesMissing("@quina/protocol"))
    #expect(m.title == "Falten els paquets del codi")
    #expect(m.detail.contains("«@quina/protocol»") && m.detail.contains("Torneu a instal·lar l'app"))
  }

  @Test func anyOtherExitKeepsTheCodeAndTheLog() {
    let m = OwnMessage.supervisorExited(code: 2, logPath: "/h/logs/supervisor.log", logTail: "supervisor: --port must be a port number")
    #expect(m == .nodeFailed("exit 2; /h/logs/supervisor.log"))
    #expect(m.detail.hasPrefix("L'app ho torna a provar sola."))
  }
}
