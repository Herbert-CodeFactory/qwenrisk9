// Simplified world map data structure
// Each province is an object with:
// - provinceId: unique identifier (e.g., "country_province_3")
// - owner: playerId or null (unclaimed)
// - terrain: 'mountain', 'plains', 'jungle', 'desert'
// - neighbors: array of neighboring province IDs

const WORLD = {
  // Simplified country data with capital provinces and territories
  countries: [
    {
      id: "usa",
      name: "United States",
      color: "#FF6B35",
      capitalId: "usa_capital_1",
      provinces: {
        capitals: ["usa_capital_1"],
        territories: [
          "usa_alaska_1", "usa_alaska_2",
          "usa_california_1", "usa_california_2", 
          "usa_texas_1", "usa_texas_2",
          "usa_florida_1", "usa_florida_2",
          "usa_newyork_1", "usa_newyork_2",
          "usa_pennsylvania_1", "usa_pennsylvania_2",
          "usa_illinois_1", "usa_illinois_2",
          "usa_michigan_1", "usa_michigan_2",
          "usa_georgia_1", "usa_georgia_2",
          "usa_northcarolina_1", "usa_northcarolina_2",
          "usa_southcarolina_1", "usa_southcarolina_2",
          "usa_virginia_1", "usa_virginia_2",
          "usa_washington_1", "usa_washington_2"
        ]
      }
    },
    {
      id: "china",
      name: "China",
      color: "#E53935",
      capitalId: "china_capital_1",
      provinces: {
        capitals: ["china_capital_1"],
        territories: [
          "china_beijing_1", "china_beijing_2",
          "china_shanghai_1", "china_shanghai_2", 
          "china_guangzhou_1", "china_guangzhou_2",
          "china_chengdu_1", "china_chengdu_2",
          "china_wuhan_1", "china_wuhan_2",
          "china_nanjing_1", "china_nanjing_2",
          "china_hzhou_1", "china_hzhou_2",
          "china_kunming_1", "china_kunming_2",
          "china_xi_an_1", "china_xi_an_2"
        ]
      }
    },
    {
      id: "russia",
      name: "Russia",
      color: "#FF3D00",
      capitalId: "russia_capital_1",
      provinces: {
        capitals: ["russia_capital_1"],
        territories: [
          "russia_moscow_1", "russia_moscow_2",
          "russia_st_petersburg_1", "russia_st_petersburg_2", 
          "russia_sevastopol_1", "russia_sevastopol_2",
          "russia_khabarovsk_1", "russia_khabarovsk_2",
          "russia_vladivostok_1", "russia_vladivostok_2",
          "russia_newlyuchensk_1", "russia_newlyuchensk_2"
        ]
      }
    },
    {
      id: "brazil",
      name: "Brazil",
      color: "#F7931E",
      capitalId: "brazil_capital_1",
      provinces: {
        capitals: ["brazil_capital_1"],
        territories: [
          "brazil_brasilia_1", "brazil_brasilia_2",
          "brazil_sao_paulo_1", "brazil_sao_paulo_2", 
          "brazil_rio_1", "brazil_rio_2",
          "brazil_salvador_1", "brazil_salvador_2",
          "brazil_fortaleza_1", "brazil_fortaleza_2",
          "brazil_manaus_1", "brazil_manaus_2"
        ]
      }
    },
    {
      id: "india",
      name: "India",
      color: "#388E3C",
      capitalId: "india_capital_1",
      provinces: {
        capitals: ["india_capital_1"],
        territories: [
          "india_newdelhi_1", "india_newdelhi_2",
          "india_mumbai_1", "india_mumbai_2", 
          "india_kolkata_1", "india_kolkata_2",
          "india_chennai_1", "india_chennai_2",
          "india_bangalore_1", "india_bangalore_2"
        ]
      }
    },
    {
      id: "japan",
      name: "Japan",
      color: "#0D47A1",
      capitalId: "japan_capital_1",
      provinces: {
        capitals: ["japan_capital_1"],
        territories: [
          "japan_tokyo_1", "japan_tokyo_2", 
          "japan_osaka_1", "japan_osaka_2", 
          "japan_yokohama_1", "japan_yokohama_2",
          "japan_kyoto_1", "japan_kyoto_2",
          "japan_nagoya_1", "japan_nagoya_2"
        ]
      }
    },
    {
      id: "australia",
      name: "Australia",
      color: "#795548",
      capitalId: "australia_capital_1",
      provinces: {
        capitals: ["australia_capital_1"],
        territories: [
          "australia_canberra_1", "australia_canberra_2",
          "australia_sydney_1", "australia_sydney_2", 
          "australia_melbourne_1", "australia_melbourne_2",
          "australia_perth_1", "australia_perth_2",
          "australia_adelaide_1", "australia_adelaide_2"
        ]
      }
    },
    {
      id: "canada",
      name: "Canada",
      color: "#C60C30",
      capitalId: "canada_capital_1",
      provinces: {
        capitals: ["canada_capital_1"],
        territories: [
          "canada_ottawa_1", "canada_ottawa_2",
          "canada_toronto_1", "canada_toronto_2", 
          "canada_vancouver_1", "canada_vancouver_2",
          "canada_montreal_1", "canada_montreal_2",
          "canada_edmonton_1", "canada_edmonton_2"
        ]
      }
    },
    {
      id: "uk",
      name: "United Kingdom",
      color: "#1565C0",
      capitalId: "uk_capital_1",
      provinces: {
        capitals: ["uk_capital_1"],
        territories: [
          "uk_london_1", "uk_london_2",
          "uk_manchester_1", "uk_manchester_2", 
          "uk_birmingham_1", "uk_birmingham_2",
          "uk_leeds_1", "uk_leeds_2",
          "uk_glasgow_1", "uk_glasgow_2"
        ]
      }
    },
    {
      id: "france",
      name: "France",
      color: "#5E35B1",
      capitalId: "france_capital_1",
      provinces: {
        capitals: ["france_capital_1"],
        territories: [
          "france_paris_1", "france_paris_2",
          "france_lyon_1", "france_lyon_2", 
          "france_marseille_1", "france_marseille_2",
          "france_toulouse_1", "france_toulouse_2",
          "france_nice_1", "france_nice_2"
        ]
      }
    },
    {
      id: "germany",
      name: "Germany",
      color: "#00838F",
      capitalId: "germany_capital_1",
      provinces: {
        capitals: ["germany_capital_1"],
        territories: [
          "germany_berlin_1", "germany_berlin_2",
          "germany_hamburg_1", "germany_hamburg_2", 
          "germany_munich_1", "germany_munich_2",
          "germany_cologne_1", "germany_cologne_2",
          "germany_frankfurt_1", "germany_frankfurt_2"
        ]
      }
    },
    {
      id: "italy",
      name: "Italy",
      color: "#D84315",
      capitalId: "italy_capital_1",
      provinces: {
        capitals: ["italy_capital_1"],
        territories: [
          "italy_rome_1", "italy_rome_2",
          "italy_milan_1", "italy_milan_2", 
          "italy_naples_1", "italy_naples_2",
          "italy_turin_1", "italy_turin_2",
          "italy_palermo_1", "italy_palermo_2"
        ]
      }
    },
    {
      id: "spain",
      name: "Spain",
      color: "#B71C1C",
      capitalId: "spain_capital_1",
      provinces: {
        capitals: ["spain_capital_1"],
        territories: [
          "spain_madrid_1", "spain_madrid_2",
          "spain_barcelona_1", "spain_barcelona_2", 
          "spain_valencia_1", "spain_valencia_2",
          "spain_seville_1", "spain_seville_2",
          "spain_bilbao_1", "spain_bilbao_2"
        ]
      }
    },
    {
      id: "argentina",
      name: "Argentina",
      color: "#8E24AA",
      capitalId: "argentina_capital_1",
      provinces: {
        capitals: ["argentina_capital_1"],
        territories: [
          "argentina_buenos_aires_1", "argentina_buenos_aires_2",
          "argentina_cordoba_1", "argentina_cordoba_2", 
          "argentina_rosario_1", "argentina_rosario_2",
          "argentina_mendoza_1", "argentina_mendoza_2",
          "argentina_la_paz_1", "argentina_la_paz_2"
        ]
      }
    },
    {
      id: "egypt",
      name: "Egypt",
      color: "#FFB300",
      capitalId: "egypt_capital_1",
      provinces: {
        capitals: ["egypt_capital_1"],
        territories: [
          "egypt_cairo_1", "egypt_cairo_2",
          "egypt_alexandria_1", "egypt_alexandria_2", 
          "egypt_giza_1", "egypt_giza_2",
          "egypt_luxor_1", "egypt_luxor_2",
          "egypt_aswan_1", "egypt_aswan_2"
        ]
      }
    },
    {
      id: "mexico",
      name: "Mexico",
      color: "#C62828",
      capitalId: "mexico_capital_1",
      provinces: {
        capitals: ["mexico_capital_1"],
        territories: [
          "mexico_mexico_city_1", "mexico_mexico_city_2",
          "mexico_guadalajara_1", "mexico_guadalajara_2", 
          "mexico_monterrey_1", "mexico_monterrey_2",
          "mexico_puebla_1", "mexico_puebla_2",
          "mexico_tijuana_1", "mexico_tijuana_2"
        ]
      }
    },
    {
      id: "saudi_arabia",
      name: "Saudi Arabia",
      color: "#5D4037",
      capitalId: "saudi_arabia_capital_1",
      provinces: {
        capitals: ["saudi_arabia_capital_1"],
        territories: [
          "saudi_arabia_riyadh_1", "saudi_arabia_riyadh_2",
          "saudi_arabia_jeddah_1", "saudi_arabia_jeddah_2", 
          "saudi_arabia_mekka_1", "saudi_arabia_mekka_2",
          "saudi_arabia_medina_1", "saudi_arabia_medina_2"
        ]
      }
    },
    {
      id: "south_africa",
      name: "South Africa",
      color: "#00897B",
      capitalId: "south_africa_capital_1",
      provinces: {
        capitals: ["south_africa_capital_1"],
        territories: [
          "south_africa_pretoria_1", "south_africa_pretoria_2",
          "south_africa_cape_town_1", "south_africa_cape_town_2", 
          "south_africa_durban_1", "south_africa_durban_2",
          "south_africa_johannesburg_1", "south_africa_johannesburg_2"
        ]
      }
    },
    {
      id: "kenya",
      name: "Kenya",
      color: "#76FF03",
      capitalId: "kenya_capital_1",
      provinces: {
        capitals: ["kenya_capital_1"],
        territories: [
          "kenya_nairobi_1", "kenya_nairobi_2",
          "kenya_mombasa_1", "kenya_mombasa_2", 
          "kenya_kisumu_1", "kenya_kisumu_2",
          "kenya_naivasha_1", "kenya_naivasha_2"
        ]
      }
    },
    {
      id: "egypt_ai",
      name: "Egypt AI Territory",
      color: "#E65100",
      capitalId: "egypt_capital_1",
      provinces: {
        capitals: ["egypt_capital_1"],
        territories: [
          "egypt_cairo_1", "egypt_cairo_2",
          "egypt_alexandria_1", "egypt_alexandria_2", 
          "egypt_giza_1", "egypt_giza_2"
        ]
      }
    },
  ],

  // Generate map with terrain and connections
  generate(provincesConfig) {
    const allProvinces = {};
    
    for (const country of this.countries) {
      if (!country.provinces.territories || country.provinces.territories.length === 0) continue;
      
      for (let i = 0; i < country.provinces.territories.length; i++) {
        const provinceId = country.provinces.territories[i];
        const idx = Math.floor(i / country.provinces.capitals.length);
        
        // Assign terrain based on country and index
        let terrain = 'plains';
        if (idx % 3 === 0) terrain = 'mountain';
        if (idx % 5 === 0) terrain = 'jungle';
        if (idx % 7 === 0) terrain = 'desert';
        
        // Capital province
        if (country.provinces.capitals.includes(provinceId)) {
          allProvinces[provinceId] = {
            provinceId,
            countryId: country.id,
            owner: null, // Unclaimed initially
            capital: true,
            terrain,
            neighbors: [] // Will be populated later
          };
        } else {
          allProvinces[provinceId] = {
            provinceId,
            countryId: country.id,
            owner: null,
            capital: false,
            terrain,
            neighbors: []
          };
        }
      }
    }
    
    return allProvinces;
  },

  // Generate neighbor relationships (simplified)
  addNeighbors(provinces) {
    // Simplified neighbor generation - in production this would use
    // actual geographic data or adjacency graph
    
    for (const [id, province] of Object.entries(provinces)) {
      // Each province connects to some neighbors
      const count = Math.floor(Math.random() * 4) + 2; // 2-5 neighbors
      
      let connections = 0;
      for (const otherId of Object.keys(provinces)) {
        if (id === otherId) continue;
        
        // Connect to random other provinces (simplified adjacency)
        if (connections < count) {
          province.neighbors.push(otherId);
          connections++;
        }
      }
      
      // Ensure neighbors are bidirectional
      for (const neighborId of province.neighbors) {
        if (!provinces[neighborId]) continue;
        
        const neighbor = provinces[neighborId];
        if (!neighbor.neighbors.includes(id)) {
          neighbor.neighbors.push(id);
        }
      }
    }
    
    return provinces;
  },

  // Get province by ID
  get(provinceId) {
    return this[provinceId] || null;
  },

  // Get all provinces owned by a player
  getPlayerTerritories(playerId) {
    return Object.values(this).filter(p => p.owner === playerId);
  },

  // Check if province is owned by player
  isPlayerOwned(province, playerId) {
    return province && province.owner === playerId;
  },

  // Get unclaimed provinces
  getUnclaimed() {
    return Object.values(this).filter(p => !p.owner);
  }
};

// Export map data
module.exports = WORLD;
