import Foundation

@main
struct RequestTests {
    static func main() throws {
        let fixture = try String(contentsOfFile: CommandLine.arguments[1], encoding: .utf8)
        for line in fixture.split(separator: "\n") {
            let test = line.split(separator: "\t")
            let allowed = ProviderRequest.make(String(test[1]), accept: test.count == 3 ? String(test[2]) : "application/json") != nil
            precondition(allowed == (test[0] == "allow"), "Unexpected route decision: " + String(test[1]))
        }

        for (host, path) in ProviderRequest.endpoints {
            let raw = "https://" + host + path + "?q=A%26B"
            precondition(ProviderRequest.make(raw, accept: "application/json")?.httpMethod == "GET")
            precondition(ProviderRequest.make(raw, accept: "text/html") == nil)
        }
        precondition(ProviderRequest.make("https://photon.komoot.io/api/?q=Example", accept: "application/json") != nil)
        precondition(ProviderRequest.make("https://photon.komoot.io/reverse/?lat=0&lon=0", accept: "application/json") == nil)
        let county = "https://services2.arcgis.com/w657bnjzrjguNyOy/arcgis/rest/services/Pardata_Juris/FeatureServer/"
        precondition(ProviderRequest.make(county + "1/query?f=json", accept: "application/json") != nil)
        precondition(ProviderRequest.make(county + "0/query?f=json", accept: "application/json") == nil)
        let key = "https://keys.openpgp.org/vks/v1/by-email/"
        precondition(ProviderRequest.make(key + "test%40example.org", accept: "application/pgp-keys") != nil)
        for suffix in ["x", "a%40b%2Fc", "%00a%40b", "a%40b?x", "a%40b#x"] {
            precondition(ProviderRequest.make(key + suffix, accept: "application/pgp-keys") == nil)
        }
        for value in ["http://www.wikidata.org/w/api.php", "https://www.wikidata.org:444/w/api.php",
                      "https://account@www.wikidata.org/w/api.php", "https://www.wikidata.org.evil.invalid/w/api.php",
                      "https://www.wikidata.org/w/api.php#fragment", "https://api.crossref.org/works/extra",
                      "https://api.crossref.org/works%2f..", "https://api.crossref.org/works\n"] {
            precondition(ProviderRequest.make(value, accept: "application/json") == nil)
        }
        print("Verified iOS provider request boundaries.")
    }
}
