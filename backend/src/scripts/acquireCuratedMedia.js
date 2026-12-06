/* eslint-disable no-console */
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { verifyImageBufferSignature } from '../services/media.service.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../../..');
const MANIFEST_PATH = path.join(
  REPO_ROOT,
  'backend',
  'src',
  'modules',
  'travelData',
  'seed',
  'media',
  'curatedMediaManifest.json'
);

const USER_AGENT = 'WanderwiseEducationalCapstone/1.0 (https://wanderwise.local; media-curation)';

const BAD_FILENAME_RE =
  /(?:map|plan|diagram|svg|chart|logo|coat_of_arms|emblem|flag|stamp|coin|locator|route_map|signboard|plaque|inscription|ticket|menu|pdf|portal|collage|montage)/i;
const BAD_LICENSE_RE = /(?:all rights reserved|fair use|non-commercial|nc|nd)/i;

const DESTINATION_IMAGE_SPECS = [
  {
    slug: 'shimla-himachal-pradesh',
    name: 'Shimla',
    queries: [
      { wikiTitle: 'The_Ridge,_Shimla', q: 'Christ Church Shimla Ridge', alt: 'Christ Church and promenade along The Ridge in Shimla', caption: 'The Ridge and Christ Church overlooking forested hills in Shimla' },
      { wikiTitle: 'Kalka–Shimla_Railway', q: 'Kalka Shimla Railway train bridge', alt: 'Heritage narrow-gauge train crossing a hill bridge near Shimla', caption: 'Kalka-Shimla Himalayan mountain railway corridor' },
    ],
  },
  {
    slug: 'dharamshala-mcleod-ganj',
    name: 'Dharamshala & McLeod Ganj',
    queries: [
      { wikiTitle: 'McLeod_Ganj', q: 'McLeod Ganj Dhauladhar mountains', alt: 'Snow-capped Dhauladhar peaks rising behind McLeod Ganj and Dharamshala', caption: 'Dhauladhar mountain range above McLeod Ganj in Kangra Valley' },
      { wikiTitle: 'Namgyal_Monastery', q: 'Tsuglagkhang Namgyal Monastery Dharamshala', alt: 'Tibetan Buddhist temple roofs at Tsuglagkhang Complex in McLeod Ganj', caption: 'Monastic courtyard in upper Dharamshala' },
    ],
  },
  {
    slug: 'spiti-valley-himachal',
    name: 'Spiti Valley',
    queries: [
      { wikiTitle: 'Key_Monastery', q: 'Key Monastery Spiti Valley', alt: 'Hilltop Key Monastery overlooking the braided Spiti River valley', caption: 'Key Monastery perched above the high-altitude Spiti Valley' },
      { wikiTitle: 'Spiti', q: 'Spiti Valley Himachal Pradesh mountains', alt: 'High-altitude desert mountains and cliffs across Spiti Valley', caption: 'Trans-Himalayan cold desert slopes across Spiti' },
    ],
  },
  {
    slug: 'rishikesh-uttarakhand',
    name: 'Rishikesh',
    queries: [
      { wikiTitle: 'Lakshman_Jhula', q: 'Lakshman Jhula Rishikesh Ganga', alt: 'Suspension footbridge spanning the Ganga River in Rishikesh', caption: 'Lakshman Jhula and forested Garhwal foothills in Rishikesh' },
      { wikiTitle: 'Rishikesh', q: 'Triveni Ghat Rishikesh evening', alt: 'Riverfront steps and temple spires along the Ganga in Rishikesh', caption: 'Ganga riverfront ghats in Rishikesh' },
    ],
  },
  {
    slug: 'nainital-uttarakhand',
    name: 'Nainital',
    queries: [
      { wikiTitle: 'Nainital_Lake', q: 'Naini Lake Nainital Uttarakhand', alt: 'Crescent-shaped Naini Lake nestled in wooded Kumaon hills', caption: 'Naini Lake surrounded by forested slopes in Nainital' },
      { wikiTitle: 'Nainital', q: 'Nainital hills town view', alt: 'Hillside view overlooking Nainital valley and emerald lake', caption: 'Scenic viewpoint over Nainital lake basin' },
    ],
  },
  {
    slug: 'auli-uttarakhand',
    name: 'Auli',
    queries: [
      { q: 'Nanda Devi in Auli', alt: 'Snow-capped Himalayan peaks including Nanda Devi rising above Auli', caption: 'Nanda Devi massif viewed from the alpine slopes of Auli' },
      { q: 'Auli ropeway ski slopes Garhwal', alt: 'Auli alpine meadow and coniferous slopes in Uttarakhand', caption: 'Alpine oak and conifer ridges in Auli, Garhwal Himalayas' },
    ],
  },
  {
    slug: 'jaipur-rajasthan',
    name: 'Jaipur',
    queries: [
      { wikiTitle: 'Hawa_Mahal', q: 'East facade Hawa Mahal Jaipur', alt: 'Honeycombed pink sandstone facade of Hawa Mahal in the Pink City of Jaipur', caption: 'Hawa Mahal terracotta facade in the Walled City of Jaipur' },
      { wikiTitle: 'Jal_Mahal', q: 'Jal Mahal Man Sagar Lake Jaipur', alt: 'Jal Mahal sandstone palace rising from Man Sagar Lake in Jaipur', caption: 'Jal Mahal in Man Sagar Lake outside the Walled City of Jaipur' },
      { wikiTitle: 'City_Palace,_Jaipur', q: 'City Palace Jaipur courtyard', alt: 'Ornately painted courtyard and pavilions inside City Palace, Jaipur', caption: 'City Palace historic courtyard in Jaipur' },
    ],
  },
  {
    slug: 'udaipur-rajasthan',
    name: 'Udaipur',
    queries: [
      { wikiTitle: 'Lake_Pichola', q: 'Lake Pichola City Palace Udaipur', alt: 'Palaces and marble pavilions rising above Lake Pichola in Udaipur', caption: 'Lake Pichola and City Palace waterfront in Udaipur' },
      { wikiTitle: 'City_Palace,_Udaipur', q: 'City Palace Udaipur exterior', alt: 'Arched balconies and stone facade of Udaipur City Palace', caption: 'City Palace overlooking Lake Pichola' },
    ],
  },
  {
    slug: 'jaisalmer-rajasthan',
    name: 'Jaisalmer',
    queries: [
      { wikiTitle: 'Jaisalmer_Fort', q: 'Jaisalmer Fort Rajasthan', alt: 'Golden sandstone battlements of Sonar Quila (Jaisalmer Fort) above desert town', caption: 'Living sandstone fortress of Jaisalmer rising above the Thar Desert' },
      { q: 'Thar Desert Sam Sand Dunes Jaisalmer', alt: 'Wind-sculpted golden sand dunes in the Thar Desert near Jaisalmer', caption: 'Thar Desert dunes outside Jaisalmer' },
    ],
  },
  {
    slug: 'jodhpur-rajasthan',
    name: 'Jodhpur',
    queries: [
      { wikiTitle: 'Mehrangarh', q: 'Mehrangarh Fort blue city Jodhpur', alt: 'Massive sandstone ramparts of Mehrangarh Fort overlooking Jodhpur blue houses', caption: 'Mehrangarh Fort towering above Jodhpur’s indigo old quarters' },
      { wikiTitle: 'Jaswant_Thada', q: 'Jaswant Thada Jodhpur', alt: 'Carved white marble cenotaph of Jaswant Thada near Mehrangarh Fort', caption: 'Jaswant Thada marble memorial in Jodhpur' },
    ],
  },
  {
    slug: 'munnar-kerala',
    name: 'Munnar',
    queries: [
      { wikiTitle: 'Munnar', q: 'Munnar tea plantations hills Kerala', alt: 'Rolling emerald tea estates across misty Western Ghats hills in Munnar', caption: 'Contoured tea gardens across the hills around Munnar' },
      { q: 'Mattupetty Dam Munnar lake', alt: 'Forested reservoir shoreline at Mattupetty near Munnar', caption: 'Mattupetty valley reservoir in Idukki district' },
    ],
  },
  {
    slug: 'alleppey-kerala',
    name: 'Alleppey (Alappuzha)',
    queries: [
      { wikiTitle: 'Alappuzha', q: 'Houseboat Alappuzha backwaters Kerala', alt: 'Traditional wooden kettuvallam houseboat cruising palm-lined Alappuzha backwaters', caption: 'Palm-fringed canals and traditional houseboats in Alleppey' },
      { q: 'Kuttanad Alappuzha canals', alt: 'Tranquil waterways and coconut palms in Kuttanad near Alappuzha', caption: 'Kuttanad canal network in Alappuzha district' },
    ],
  },
  {
    slug: 'wayanad-kerala',
    name: 'Wayanad',
    queries: [
      { wikiTitle: 'Wayanad_district', q: 'Chembra Peak Wayanad Kerala', alt: 'Cloud-draped forested hills around Chembra in Wayanad, Kerala', caption: 'Western Ghats mist and green slopes in Wayanad' },
      { wikiTitle: 'Banasura_Sagar_Dam', q: 'Banasura Sagar Dam Wayanad', alt: 'Forested islands across Banasura Sagar reservoir in Wayanad', caption: 'Banasura Sagar hills and reservoir in Wayanad' },
    ],
  },
  {
    slug: 'fort-kochi-kerala',
    name: 'Kochi (Fort Kochi)',
    queries: [
      { wikiTitle: 'Fort_Kochi', q: 'Chinese fishing nets Fort Kochi', alt: 'Cantilevered wooden Chinese fishing nets along the Fort Kochi shoreline', caption: 'Historic cantilevered Chinese fishing nets at Fort Kochi' },
      { q: 'Jew Town Mattancherry Fort Kochi', alt: 'Tree-lined colonial and spice warehouse streets in Fort Kochi', caption: 'Heritage port lanes in Fort Kochi, Kerala' },
    ],
  },
  {
    slug: 'north-goa-india',
    name: 'North Goa',
    queries: [
      { wikiTitle: 'Fort_Aguada', q: 'Fort Aguada Goa coastline', alt: 'Laterite ramparts and lighthouse at Fort Aguada overlooking the Arabian Sea in North Goa', caption: 'Fort Aguada coastal headland in North Goa' },
      { q: 'Chapora Fort Vagator Goa beach', alt: 'Laterite walls of Chapora Fort overlooking Vagator coast in North Goa', caption: 'Chapora headland overlooking North Goa beaches' },
    ],
  },
  {
    slug: 'south-goa-india',
    name: 'South Goa',
    queries: [
      { wikiTitle: 'Palolem_Beach', q: 'Palolem Beach South Goa', alt: 'Palm-fringed crescent cove of Palolem Beach in South Goa', caption: 'Calm crescent shoreline of Palolem in South Goa' },
      { wikiTitle: 'Agonda_Beach', q: 'Agonda Beach South Goa', alt: 'Quiet golden sand stretch and coastal headland at Agonda Beach, South Goa', caption: 'Agonda coastline in South Goa' },
    ],
  },
  {
    slug: 'hampi-karnataka',
    name: 'Hampi',
    queries: [
      { wikiTitle: 'Virupaksha_Temple,_Hampi', q: 'Virupaksha Temple Hampi boulders', alt: 'Tall tiered gopuram of Virupaksha Temple set amid Hampi granite boulders', caption: 'Virupaksha Temple complex anchored along the Tungabhadra in Hampi' },
      { q: 'Lotus Mahal Hampi Vijayanagara', alt: 'Multi-arched Indo-Islamic Lotus Mahal pavilion in the Royal Enclosure at Hampi', caption: 'Lotus Mahal pavilion in Hampi ruins' },
    ],
  },
  {
    slug: 'coorg-kodagu-karnataka',
    name: 'Coorg (Kodagu)',
    queries: [
      { wikiTitle: 'Abbey_Falls', q: 'Abbey Falls Coorg Kodagu', alt: 'Abbey Falls cascading through misty coffee and forest slopes in Kodagu', caption: 'Abbey Falls amidst Western Ghats estates in Coorg' },
      { wikiTitle: 'Kodagu_district', q: 'Mandalpatti Coorg Kodagu hills', alt: 'Mist-touched Western Ghats shola ridges across Kodagu district', caption: 'Highland valley vistas in Kodagu (Coorg)' },
    ],
  },
  {
    slug: 'mysuru-karnataka',
    name: 'Mysuru',
    queries: [
      { wikiTitle: 'Mysore_Palace', q: 'Mysore Palace exterior Mysuru', alt: 'Domes, arches, and lawns of Amba Vilas Palace in Mysuru', caption: 'Mysuru Palace complex in southern Karnataka' },
      { wikiTitle: 'Chamundi_Hills', q: 'Chamundeshwari Temple Chamundi Hill Mysore', alt: 'Temple tower atop Chamundi Hill overlooking Mysuru', caption: 'Chamundi Hill landmark above Mysuru' },
    ],
  },
  {
    slug: 'ooty-coonoor-tamil-nadu',
    name: 'Ooty & Coonoor (Nilgiris)',
    queries: [
      { wikiTitle: 'Nilgiri_Mountain_Railway', q: 'Nilgiri Mountain Railway Ooty Coonoor', alt: 'Blue mountain passenger train curving through green Nilgiri hills toward Ooty', caption: 'Nilgiri Mountain Railway winding between Coonoor and Ooty' },
      { wikiTitle: 'Coonoor', q: 'Coonoor tea plantations Nilgiris', alt: 'Nilgiri tea estates terraced across steep misty hillsides near Coonoor', caption: 'Nilgiri Biosphere tea hills around Coonoor' },
    ],
  },
  {
    slug: 'mahabalipuram-tamil-nadu',
    name: 'Mahabalipuram',
    queries: [
      { wikiTitle: 'Shore_Temple', q: 'Shore Temple Mahabalipuram Bay of Bengal', alt: '7th-century carved granite Shore Temple beside the Bay of Bengal in Mahabalipuram', caption: 'Pallava-era Shore Temple along the Coromandel Coast' },
      { wikiTitle: 'Pancha_Rathas', q: 'Pancha Rathas Mahabalipuram', alt: 'Monolithic stone-carved Pancha Rathas shrine monuments in Mahabalipuram', caption: 'Rock-cut Pancha Rathas complex in Mahabalipuram' },
    ],
  },
  {
    slug: 'madurai-tamil-nadu',
    name: 'Madurai',
    queries: [
      { wikiTitle: 'Meenakshi_Temple', q: 'Meenakshi Amman Temple Madurai gopuram', alt: 'Sculpted multicolored gopuram towers of Meenakshi Amman Temple in Madurai', caption: 'Meenakshi Amman Temple skyline in Madurai' },
      { q: 'Meenakshi Amman Temple Madurai Gopuram', alt: 'Elaborately painted stucco sculptures on a towering Madurai temple gopuram', caption: 'Detail of sculpted Dravidian gopuram in Madurai' },
    ],
  },
  {
    slug: 'aurangabad-ajanta-ellora',
    name: 'Aurangabad (Ajanta & Ellora)',
    queries: [
      { wikiTitle: 'Ajanta_Caves', q: 'Ajanta Caves Maharashtra gorge', alt: 'Crescent volcanic cliffside housing ancient rock-cut Buddhist Ajanta Caves', caption: 'Ajanta Caves carved into the Waghora River amphitheater' },
      { wikiTitle: 'Bibi_Ka_Maqbara', q: 'Bibi Ka Maqbara Aurangabad gardens', alt: 'White marble dome and formal gardens of Bibi Ka Maqbara in Aurangabad', caption: 'Bibi Ka Maqbara monument in Aurangabad' },
    ],
  },
  {
    slug: 'mahabaleshwar-panchgani',
    name: 'Mahabaleshwar & Panchgani',
    queries: [
      { wikiTitle: 'Pratapgad', q: 'Pratapgad Fort Mahabaleshwar hills', alt: 'Hilltop stone fortifications of Pratapgad overlooking Sahyadri valleys near Mahabaleshwar', caption: 'Pratapgad Fort along the Western Ghats ridge near Mahabaleshwar' },
      { wikiTitle: 'Panchgani', q: 'Panchgani Table Land plateau valley', alt: 'Volcanic laterite plateau overlooking Sahyadri ridges at Panchgani', caption: 'Sahyadri valley vistas around Panchgani and Mahabaleshwar' },
    ],
  },
  {
    slug: 'gangtok-sikkim',
    name: 'Gangtok',
    queries: [
      { wikiTitle: 'Lake_Tsomgo', q: 'Tsomgo Lake Changu Sikkim', alt: 'High-altitude glacial Tsomgo Lake bordered by steep Sikkim ridges above Gangtok', caption: 'Tsomgo (Changu) glacial lake in East Sikkim near Gangtok' },
      { wikiTitle: 'Rumtek_Monastery', q: 'Rumtek Monastery Sikkim Gangtok', alt: 'Vibrant traditional roofs and courtyard of Rumtek Monastery near Gangtok', caption: 'Rumtek Monastery near Gangtok' },
    ],
  },
  {
    slug: 'pelling-sikkim',
    name: 'Pelling',
    queries: [
      { wikiTitle: 'Pelling', q: 'Kangchenjunga view Pelling Sikkim', alt: 'Snow-crowned Kangchenjunga peaks towering above misty West Sikkim ridges from Pelling', caption: 'Kangchenjunga massif rising above Pelling ridges' },
      { wikiTitle: 'Pemayangtse_Monastery', q: 'Pemayangtse Monastery Pelling', alt: 'Hilltop Himalayan monastic architecture at Pemayangtse near Pelling', caption: 'Historic Pemayangtse Monastery in West Sikkim' },
    ],
  },
  {
    slug: 'shillong-sohra-meghalaya',
    name: 'Shillong & Cherrapunji (Sohra)',
    queries: [
      { wikiTitle: 'Nohkalikai_Falls', q: 'Nohkalikai Falls Cherrapunji Meghalaya', alt: 'Nohkalikai waterfall plunging into a turquoise pool from Khasi Hills limestone cliffs', caption: 'Nohkalikai Falls near Sohra (Cherrapunji) in Meghalaya' },
      { wikiTitle: 'Umiam_Lake', q: 'Umiam Lake Shillong Meghalaya', alt: 'Pine-covered islands across Umiam Lake along the highway to Shillong', caption: 'Umiam Lake in Meghalaya’s Khasi Hills' },
    ],
  },
  {
    slug: 'kaziranga-assam',
    name: 'Kaziranga',
    queries: [
      { wikiTitle: 'Kaziranga_National_Park', q: 'Kaziranga National Park wetland elephant grass', alt: 'Brahmaputra floodplain grasslands and wetland beels in Kaziranga National Park', caption: 'Tall elephant-grass floodplains across Kaziranga, Assam' },
      { q: 'Assam tea estate Brahmaputra valley', alt: 'Emerald tea garden slopes interspersed with shade trees in Assam', caption: 'Assam tea estates along the Brahmaputra basin' },
    ],
  },
  {
    slug: 'tawang-arunachal-pradesh',
    name: 'Tawang',
    queries: [
      { wikiTitle: 'Tawang_Monastery', q: 'Tawang Monastery Arunachal Pradesh', alt: 'Hilltop Tawang Monastery complex surrounded by steep eastern Himalayan slopes', caption: '17th-century Tawang Monastery overlooking the Tawang Chu valley' },
      { wikiTitle: 'Sela_Pass', q: 'Sela Pass Tawang snow lake', alt: 'High mountain pass glacial lake framed by snowy eastern Himalayan ridges', caption: 'Sela Pass alpine gateway on the route to Tawang' },
    ],
  },
  {
    slug: 'leh-ladakh-india',
    name: 'Leh-Ladakh',
    queries: [
      { q: 'Pangong Lake Ladakh blue mountains', alt: 'High-altitude turquoise Pangong Tso ringed by arid Ladakh peaks', caption: 'Pangong Tso stretching across high trans-Himalayan valleys in Ladakh' },
      { wikiTitle: 'Leh_Palace', q: 'Leh Palace Ladakh town', alt: 'Nine-story historic Leh Palace rising above Leh town and the Indus Valley', caption: 'Leh Palace overlooking the trans-Himalayan town of Leh' },
    ],
  },
  {
    slug: 'darjeeling-west-bengal',
    name: 'Darjeeling',
    queries: [
      { q: 'Darjeeling tea estate slopes mountains', alt: 'Emerald tea terraces draped across misty Darjeeling hillsides with Himalayan horizon', caption: 'High-elevation tea estates descending the slopes of Darjeeling' },
      { q: 'Darjeeling Himalayan Railway DHR train', alt: 'Heritage narrow-gauge Darjeeling Himalayan Railway passenger train curving through hill streets', caption: 'Darjeeling Himalayan Railway heritage line' },
    ],
  },
  {
    slug: 'varanasi-uttar-pradesh',
    name: 'Varanasi',
    queries: [
      { wikiTitle: 'Ghats_in_Varanasi', q: 'Varanasi Ganga ghats morning boats', alt: 'Sandstone riverfront ghats and wooden rowboats moored along the Ganga in Varanasi', caption: 'Historic Ganga riverfront ghats at sunrise in Varanasi' },
      { wikiTitle: 'Dhamek_Stupa', q: 'Dhamek Stupa Sarnath Varanasi', alt: 'Carved stone and brick Dhamek Stupa surrounded by parkland in Sarnath', caption: 'Dhamek Stupa at historic Sarnath near Varanasi' },
    ],
  },
  {
    slug: 'havelock-island-andaman',
    name: 'Havelock Island (Swaraj Dweep)',
    queries: [
      { wikiTitle: 'Swaraj_Dweep', q: 'Kalapathar Beach Havelock Andaman', alt: 'Turquoise Andaman Sea waters and white sand bordered by tropical trees on Swaraj Dweep', caption: 'Coastal bays and turquoise reefs on Swaraj Dweep (Havelock Island)' },
      { q: 'Elephant Beach Havelock Island', alt: 'Coral sand cove and calm Andaman Sea shallows on Swaraj Dweep', caption: 'Andaman Sea coastal shallows at Havelock Island' },
    ],
  },
];

const ATTRACTION_IMAGE_SPECS = [
  {
    slug: 'amber-fort-jaipur',
    name: 'Amber Fort',
    queries: [
      { q: 'Amber Fort Maota Lake Jaipur', alt: 'Hilltop sandstone ramparts of Amber Fort reflected in Maota Lake near Jaipur', caption: 'Amber Fort (Amer Fort) rising above Maota Lake' },
      { q: 'Sheesh Mahal Amber Fort', alt: 'Intricate inlaid mirror ceiling and walls inside Sheesh Mahal at Amber Fort', caption: 'Sheesh Mahal mirror chambers inside Amber Fort' },
    ],
  },
  {
    slug: 'jantar-mantar-jaipur',
    name: 'Jantar Mantar Jaipur',
    queries: [
      { q: 'Samrat Yantra Jantar Mantar Jaipur', alt: 'Monumental limestone sundial Samrat Yantra at Jantar Mantar observatory in Jaipur', caption: 'Samrat Yantra astronomical sundial at Jantar Mantar, Jaipur' },
    ],
  },
  {
    slug: 'vittala-temple-hampi',
    name: 'Vittala Temple Complex',
    queries: [
      { q: 'Stone Chariot Vittala Temple Hampi', alt: 'Finely carved granite Stone Chariot shrine at Vittala Temple Complex in Hampi', caption: 'Iconic monolithic Stone Chariot inside Vittala Temple, Hampi' },
    ],
  },
  {
    slug: 'eravikulam-national-park-munnar',
    name: 'Eravikulam National Park',
    queries: [
      { q: 'Nilgiri tahr Eravikulam National Park', alt: 'Endangered Nilgiri tahr on high-elevation rocky grasslands in Eravikulam National Park', caption: 'Nilgiri tahr in the protected grasslands of Eravikulam National Park' },
      { q: 'Eravikulam National Park Rajamala', alt: 'Rolling high-altitude shola hills inside Eravikulam National Park near Munnar', caption: 'High-elevation Rajamala slopes in Eravikulam National Park' },
    ],
  },
  {
    slug: 'thiksey-monastery-ladakh',
    name: 'Thiksey Monastery',
    queries: [
      { wikiTitle: 'Thikse_Monastery', q: 'Thiksey Monastery Ladakh', alt: 'Tiered white and ochre buildings of Thiksey Monastery built along a hillside above the Indus Valley', caption: 'Thiksey Gompa overlooking the Indus floodplains in Ladakh' },
    ],
  },
  {
    slug: 'kaziranga-kohora-range',
    name: 'Kaziranga Central (Kohora) Range',
    queries: [
      { q: 'Indian Rhinoceros Kaziranga National Park', alt: 'Indian one-horned rhinoceros standing amid tall wetlands in Kaziranga Kohora Range', caption: 'One-horned rhinoceros in the Kohora wetland range of Kaziranga' },
    ],
  },
  {
    slug: 'nongriat-root-bridge-sohra',
    name: 'Nongriat Double Decker Living Root Bridge',
    queries: [
      { wikiTitle: 'Living_root_bridges', q: 'Double decker living root bridge Nongriat', alt: 'Two-tiered living root bridge woven across a clear forest stream in Nongriat, Meghalaya', caption: 'Nongriat Double Decker Living Root Bridge in East Khasi Hills' },
    ],
  },
  {
    slug: 'dashashwamedh-ghat-varanasi',
    name: 'Dashashwamedh Ghat',
    queries: [
      { wikiTitle: 'Dashashwamedh_Ghat', q: 'Dashashwamedh Ghat Varanasi', alt: 'Riverfront stone steps, umbrellas, and wooden boats at Dashashwamedh Ghat in Varanasi', caption: 'Dashashwamedh Ghat along the Ganga riverfront in Varanasi' },
    ],
  },
  {
    slug: 'kailasa-temple-ellora',
    name: 'Kailasa Temple (Ellora Cave 16)',
    queries: [
      { wikiTitle: 'Kailasa_Temple,_Ellora', q: 'Kailasa temple Ellora Cave 16', alt: 'Monolithic basalt-carved Kailasa Temple standing inside the Ellora Cave 16 rock courtyard', caption: 'Single-rock excavated Kailasa Temple at Ellora Caves' },
    ],
  },
  {
    slug: 'radhanagar-beach-havelock',
    name: 'Radhanagar Beach (Beach No. 7)',
    queries: [
      { wikiTitle: 'Radhanagar_Beach', q: 'Radhanagar Beach Havelock Island', alt: 'Sweeping white sand shore and forest edge at Radhanagar Beach on Swaraj Dweep', caption: 'Radhanagar Beach (Beach No. 7) on Havelock Island' },
    ],
  },
];

function stripHtml(html) {
  return String(html || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchJsonWithRetry(url, retries = 3) {
  let lastErr;
  for (let attempt = 1; attempt <= retries; attempt += 1) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 15000);
      const res = await fetch(url, {
        headers: {
          'User-Agent': USER_AGENT,
          Connection: 'close',
        },
        signal: controller.signal,
      });
      clearTimeout(timeout);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (err) {
      lastErr = err;
      await sleep(500 * attempt);
    }
  }
  throw lastErr;
}

async function fetchBufferWithRetry(url, retries = 3) {
  let lastErr;
  for (let attempt = 1; attempt <= retries; attempt += 1) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 20000);
      const res = await fetch(url, {
        headers: {
          'User-Agent': USER_AGENT,
          Connection: 'close',
        },
        signal: controller.signal,
      });
      clearTimeout(timeout);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return Buffer.from(await res.arrayBuffer());
    } catch (err) {
      lastErr = err;
      await sleep(600 * attempt);
    }
  }
  throw lastErr;
}

function evaluateImagePage(page, usedTitles) {
  const title = page?.title || '';
  if (!title || usedTitles.has(title)) return null;
  if (BAD_FILENAME_RE.test(title)) return null;

  const info = page.imageinfo?.[0];
  if (!info) return null;
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(info.mime)) return null;
  if ((info.width || 0) < 900 || (info.height || 0) < 500) return null;
  if (info.width < info.height * 1.1) return null;

  const ext = info.extmetadata || {};
  const license = stripHtml(ext.LicenseShortName?.value || ext.UsageTerms?.value || '');
  if (!license || BAD_LICENSE_RE.test(license)) return null;

  const artist = stripHtml(ext.Artist?.value || ext.Credit?.value || 'Wikimedia Commons Contributor');
  const downloadUrl = info.thumburl || info.url;
  if (!downloadUrl) return null;

  return {
    wikimediaTitle: title,
    downloadUrl,
    sourceUrl: info.descriptionurl || `https://commons.wikimedia.org/wiki/${encodeURIComponent(title)}`,
    attribution: artist.slice(0, 260),
    license: license.slice(0, 140),
    mimeType: info.mime,
    originalWidth: info.width,
    originalHeight: info.height,
  };
}

async function resolveWikiLeadFileTitles(wikiTitles) {
  const titleToFile = new Map();
  for (let i = 0; i < wikiTitles.length; i += 20) {
    const chunk = wikiTitles.slice(i, i + 20);
    const url = new URL('https://en.wikipedia.org/w/api.php');
    url.searchParams.set('action', 'query');
    url.searchParams.set('redirects', '1');
    url.searchParams.set('titles', chunk.join('|'));
    url.searchParams.set('prop', 'pageimages');
    url.searchParams.set('piprop', 'name');
    url.searchParams.set('format', 'json');

    try {
      const data = await fetchJsonWithRetry(url.toString());
      const redirects = new Map((data?.query?.redirects || []).map((r) => [r.from, r.to]));
      const norm = new Map((data?.query?.normalized || []).map((n) => [n.from, n.to]));
      const pagesByTitle = new Map();
      for (const p of Object.values(data?.query?.pages || {})) {
        if (p?.title && p?.pageimage) pagesByTitle.set(p.title, `File:${p.pageimage}`);
      }
      for (const rawTitle of chunk) {
        const clean = norm.get(rawTitle) || rawTitle.replace(/_/g, ' ');
        const finalTitle = redirects.get(clean) || clean;
        if (pagesByTitle.has(finalTitle)) {
          titleToFile.set(rawTitle, pagesByTitle.get(finalTitle));
        }
      }
    } catch (err) {
      console.warn(`Wikipedia lead-image lookup chunk warning: ${err.message}`);
    }
    await sleep(200);
  }
  return titleToFile;
}

async function fetchCommonsFileInfo(fileTitle, usedTitles) {
  const apiUrl = new URL('https://commons.wikimedia.org/w/api.php');
  apiUrl.searchParams.set('action', 'query');
  apiUrl.searchParams.set('titles', fileTitle);
  apiUrl.searchParams.set('prop', 'imageinfo');
  apiUrl.searchParams.set('iiprop', 'url|size|mime|extmetadata');
  apiUrl.searchParams.set('iiurlwidth', '1280');
  apiUrl.searchParams.set('format', 'json');

  const data = await fetchJsonWithRetry(apiUrl.toString());
  const pages = Object.values(data?.query?.pages || {});
  for (const p of pages) {
    const evaluated = evaluateImagePage(p, usedTitles);
    if (evaluated) return evaluated;
  }
  return null;
}

async function searchWikimediaImage(query, usedTitles) {
  const apiUrl = new URL('https://commons.wikimedia.org/w/api.php');
  apiUrl.searchParams.set('action', 'query');
  apiUrl.searchParams.set('generator', 'search');
  apiUrl.searchParams.set('gsrsearch', `${query} filetype:bitmap`);
  apiUrl.searchParams.set('gsrnamespace', '6');
  apiUrl.searchParams.set('gsrlimit', '12');
  apiUrl.searchParams.set('prop', 'imageinfo');
  apiUrl.searchParams.set('iiprop', 'url|size|mime|extmetadata');
  apiUrl.searchParams.set('iiurlwidth', '1280');
  apiUrl.searchParams.set('format', 'json');

  const data = await fetchJsonWithRetry(apiUrl.toString());
  const pages = Object.values(data?.query?.pages || {});
  pages.sort((a, b) => (a.index ?? 999) - (b.index ?? 999));

  for (const page of pages) {
    const evaluated = evaluateImagePage(page, usedTitles);
    if (evaluated) return evaluated;
  }
  return null;
}

async function downloadAndVerifyImage(candidate, targetRelPath) {
  const fullPath = path.join(REPO_ROOT, 'frontend', 'public', targetRelPath.replace(/^\//, ''));
  const buffer = await fetchBufferWithRetry(candidate.downloadUrl);
  if (!verifyImageBufferSignature(buffer, candidate.mimeType)) {
    throw new Error(`Invalid image signature for ${candidate.wikimediaTitle}`);
  }
  await fs.mkdir(path.dirname(fullPath), { recursive: true });
  await fs.writeFile(fullPath, buffer);
  return {
    bytes: buffer.length,
    sha256: crypto.createHash('sha256').update(buffer).digest('hex'),
  };
}

async function loadExistingManifest() {
  try {
    const raw = await fs.readFile(MANIFEST_PATH, 'utf8');
    return JSON.parse(raw);
  } catch {
    return { destinations: {}, attractions: {} };
  }
}

async function fileExistsPublic(relUrl) {
  try {
    const full = path.join(REPO_ROOT, 'frontend', 'public', relUrl.replace(/^\//, ''));
    const stat = await fs.stat(full);
    return stat.size > 1000;
  } catch {
    return false;
  }
}

async function processGroup({ specs, kind, existingGroup, leadFileMap, usedTitles }) {
  const result = {};

  for (const spec of specs) {
    const items = [];
    const existingItems = Array.isArray(existingGroup?.[spec.slug]) ? existingGroup[spec.slug] : [];

    for (let i = 0; i < spec.queries.length; i += 1) {
      const qSpec = spec.queries[i];
      const existing = existingItems[i];
      if (existing && (await fileExistsPublic(existing.url))) {
        usedTitles.add(existing.wikimediaTitle);
        items.push({ ...existing, altText: qSpec.alt, caption: qSpec.caption, order: i });
        console.log(`  [${kind.toUpperCase()} CACHED] ${spec.slug}-${i + 1}: ${existing.wikimediaTitle}`);
        continue;
      }

      await sleep(250);
      try {
        let candidate = null;
        if (qSpec.wikiTitle && leadFileMap.has(qSpec.wikiTitle)) {
          candidate = await fetchCommonsFileInfo(leadFileMap.get(qSpec.wikiTitle), usedTitles);
        }
        if (!candidate) {
          candidate = await searchWikimediaImage(qSpec.q, usedTitles);
        }
        if (!candidate) {
          console.warn(`  [${kind.toUpperCase()} MISSING] ${spec.slug}: no landscape match for "${qSpec.q}"`);
          continue;
        }
        const ext = candidate.mimeType === 'image/png' ? 'png' : 'jpg';
        const relUrl = `/images/curated/${kind}/${spec.slug}-${i + 1}.${ext}`;
        const fileInfo = await downloadAndVerifyImage(candidate, relUrl);
        usedTitles.add(candidate.wikimediaTitle);
        items.push({
          publicId: `curated/${kind}/${spec.slug}-${i + 1}`,
          url: relUrl,
          altText: qSpec.alt,
          caption: qSpec.caption,
          sourceType: 'CURATED_PHOTOGRAPH',
          sourceUrl: candidate.sourceUrl,
          attribution: candidate.attribution,
          license: candidate.license,
          mimeType: candidate.mimeType,
          bytes: fileInfo.bytes,
          verificationStatus: 'NEEDS_REVIEW',
          wikimediaTitle: candidate.wikimediaTitle,
          order: i,
        });
        console.log(`  [${kind.toUpperCase()} OK] ${spec.slug}-${i + 1}: ${candidate.wikimediaTitle} (${candidate.license})`);
      } catch (err) {
        console.warn(`  [${kind.toUpperCase()} ERR] ${spec.slug}-${i + 1}: ${err.message}`);
      }
    }

    result[spec.slug] = items;
  }

  return result;
}

async function main() {
  const existing = await loadExistingManifest();
  const usedTitles = new Set();

  const allWikiTitles = [
    ...ATTRACTION_IMAGE_SPECS.flatMap((s) => s.queries.map((q) => q.wikiTitle).filter(Boolean)),
    ...DESTINATION_IMAGE_SPECS.flatMap((s) => s.queries.map((q) => q.wikiTitle).filter(Boolean)),
  ];

  console.log(`Resolving ${allWikiTitles.length} Wikipedia encyclopedic lead photos...`);
  const leadFileMap = await resolveWikiLeadFileTitles(allWikiTitles);
  console.log(`Resolved ${leadFileMap.size} Wikipedia lead images.\n`);

  console.log('Processing curated attraction photographs...');
  const attractions = await processGroup({
    specs: ATTRACTION_IMAGE_SPECS,
    kind: 'attractions',
    existingGroup: existing.attractions,
    leadFileMap,
    usedTitles,
  });

  console.log('\nProcessing curated destination photographs across all 33 Indian destinations...');
  const destinations = await processGroup({
    specs: DESTINATION_IMAGE_SPECS,
    kind: 'destinations',
    existingGroup: existing.destinations,
    leadFileMap,
    usedTitles,
  });

  const manifest = {
    generatedAt: new Date().toISOString(),
    destinations,
    attractions,
    existingAssets: {
      'kyoto-cultural-basin': {
        publicId: 'demo/kyoto-cultural-basin',
        url: '/images/destinations/kyoto.jpg',
        altText: 'Historic wooden pagoda and machiya rooftops framed by autumn foliage in Kyoto',
        caption: 'Generated editorial visual inspired by historic Higashiyama streets in Kyoto',
        sourceType: 'AI_GENERATED',
        sourceUrl: '',
        attribution: 'Wanderwise AI Image Studio (Project Internal Asset)',
        license: 'Internal Project Asset',
        verificationStatus: 'VERIFIED',
        mimeType: 'image/jpeg',
      },
      'manali-alpine-escape': {
        publicId: 'demo/manali-alpine-escape',
        url: '/images/destinations/manali.jpg',
        altText: 'Himalayan alpine valley with cedar forests and mountain river in Manali',
        caption: 'Generated editorial visual representing Himalayan pine valleys around Manali',
        sourceType: 'AI_GENERATED',
        sourceUrl: '',
        attribution: 'Wanderwise AI Image Studio (Project Internal Asset)',
        license: 'Internal Project Asset',
        verificationStatus: 'VERIFIED',
        mimeType: 'image/jpeg',
      },
    },
  };

  await fs.mkdir(path.dirname(MANIFEST_PATH), { recursive: true });
  await fs.writeFile(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

  const destFound = Object.values(manifest.destinations).filter((arr) => arr.length > 0).length;
  const attrFound = Object.values(manifest.attractions).filter((arr) => arr.length > 0).length;
  console.log(`\nManifest saved to ${MANIFEST_PATH}`);
  console.log(`Summary: ${destFound}/${DESTINATION_IMAGE_SPECS.length} destinations with photos, ${attrFound}/${ATTRACTION_IMAGE_SPECS.length} attractions with photos.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
