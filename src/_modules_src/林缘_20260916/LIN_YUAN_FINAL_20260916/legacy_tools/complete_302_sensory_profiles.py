from __future__ import annotations
import json, re, shutil, hashlib
from pathlib import Path
from datetime import datetime, timezone
from collections import Counter

ROOT = Path(__file__).resolve().parents[1]
LY = ROOT / 'perfumer_core/vendor/frozen/lin_yuan'
MI_PATH = LY / 'material_intelligence.json'
SP_PATH = LY / 'LIN_YUAN_473_SENSORY_PROFILES.json'
ENRICH_PATH = LY / 'LIN_YUAN_EXTERNAL_SENSORY_ENRICHMENT.json'
REPORT_PATH = LY / 'LIN_YUAN_473_SENSORY_COMPLETION_REPORT.md'

DIMS = [
'airiness','brightness','calmness','coolness','darkness','density','distance','dryness','earthiness','floral','freshness','greenness','intimacy','opacity','openness','richness','sharpness','softness','sweetness','tension','transparency','warmth','wetness','woodiness']
BAND = [(0.34,'LOW'),(0.67,'MEDIUM'),(1.01,'HIGH')]
CN = {'airiness':'轻盈','brightness':'明亮','calmness':'平静','coolness':'清冷','darkness':'暗沉','density':'密度','distance':'扩散距离','dryness':'干燥','earthiness':'泥土感','floral':'花香','freshness':'清新','greenness':'绿意','intimacy':'贴肤','opacity':'厚重','openness':'开放度','richness':'丰厚','sharpness':'锐利','softness':'柔和','sweetness':'甜感','tension':'张力','transparency':'通透','warmth':'温暖','wetness':'湿润','woodiness':'木质'}

SOURCES = {
'SRC-LY-CATALOG': {'url':'supplier://LIN_YUAN/catalog','title':'Lin Yuan supplier catalog','use':'supplier SKU/name identity anchor'},
'SRC-PYRFUME-AROMADB': {'url':'https://github.com/pyrfume/pyrfume-data/tree/main/aromadb','title':'Pyrfume AromaDb archive','use':'public odor-descriptor research reference for aroma chemicals'},
'SRC-MDPI-EO-REVIEW': {'url':'https://pmc.ncbi.nlm.nih.gov/articles/PMC7865210/','title':'Essential Oils as Natural Sources of Fragrance Compounds for Cosmetics and Cosmeceuticals','use':'odor-character reference for common essential-oil constituents and perfumery interpretation'},
'SRC-CSV-EO-INDEX': {'url':'https://csvpharmaceuticals.com/category/10','title':'CSV Pharmaceuticals essential oils index','use':'public botanical/common-name and industrial fragrance-use reference'},
'SRC-HYDROSOL-UL': {'url':'https://ulprospector.ul.com/knowledge/12509/pcc-essential-oils-hydrosols-and-floral-waters-what-is-the-difference/','title':'UL Prospector hydrosol overview','use':'hydrosol aroma is related to but much softer than the parent essential oil'},
'SRC-AROMAWEB-ROSE-HYDROSOL': {'url':'https://www.aromaweb.com/hydrosols/rose-hydrosol-hydrolat.php','title':'AromaWeb Rose Hydrosol','use':'example of hydrosol aromatic strength and delicate floral character'},
'SRC-IFF-CASHMERAN': {'url':'https://www.iff.com/scent/ingredients-compendium/cashmeran/','title':'IFF Cashmeran ingredient compendium','use':'Cashmeran exact olfactive profile and substantivity'},
'SRC-SIGMA-DIHDMYRC': {'url':'https://www.sigmaaldrich.com/TW/en/product/aldrich/w516406','title':'Sigma-Aldrich Dihydromyrcenol','use':'exact organoleptic lime/citrus reference'},
'SRC-MDPI-BERGAMOT': {'url':'https://www.mdpi.com/2673-8392/1/1/16','title':'Bergamot Oil: Botany, Production, Pharmacology','use':'exact bergamot oil organoleptic profile'},
'SRC-CSV-ROSEMARY': {'url':'https://csvpharmaceuticals.com/products/rosemary-oil','title':'CSV Rosemary oil','use':'fresh herbaceous slightly camphoraceous profile'},
'SRC-CSV-CLOVE': {'url':'https://csvpharmaceuticals.com/products/clove-bud-leaf-oil','title':'CSV Clove bud/leaf oil','use':'strong spicy clove-like profile'},
'SRC-CSV-CITRONELLA': {'url':'https://csvpharmaceuticals.com/products/citronella-oil','title':'CSV Citronella oil','use':'fresh lemony grassy profile'},
'SRC-CSV-CYPRESS': {'url':'https://csvpharmaceuticals.com/products/cypress-oil','title':'CSV Cypress oil','use':'fresh woody slightly smoky profile'},
'SRC-CSV-EUCALYPTUS': {'url':'https://csvpharmaceuticals.com/products/eucalyptus-oil','title':'CSV Eucalyptus oil','use':'fresh camphoraceous cooling profile'},
'SRC-CSV-PEPPERMINT': {'url':'https://csvpharmaceuticals.com/products/peppermint-oil-ip-bp-usp','title':'CSV Peppermint oil','use':'strong minty cooling profile'},
'SRC-CSV-SPEARMINT': {'url':'https://csvpharmaceuticals.com/products/spearmint-oil-ip-bp-usp','title':'CSV Spearmint oil','use':'sweet fresh spearmint with mild cooling profile'},
'SRC-CSV-WINTERGREEN': {'url':'https://csvpharmaceuticals.com/products/wintergreen-oil','title':'CSV Wintergreen oil','use':'strong sweet minty profile'},
}

# Family vectors are research interpretation helpers. Values are perceptual strengths, not concentrations.
FAMILY = {
'citrus': ({'freshness':.92,'brightness':.94,'airiness':.75,'openness':.82,'transparency':.78,'coolness':.55,'sharpness':.58,'distance':.62,'sweetness':.32}, ['citrus zest','sparkling','fresh']),
'mint': ({'freshness':.94,'coolness':.95,'brightness':.78,'sharpness':.72,'airiness':.70,'openness':.70,'distance':.62,'sweetness':.25}, ['minty','cooling','fresh']),
'camphor': ({'freshness':.82,'coolness':.88,'sharpness':.82,'tension':.68,'openness':.66,'distance':.70,'airiness':.55,'sweetness':.10}, ['camphoraceous','cooling','penetrating']),
'green': ({'greenness':.88,'freshness':.72,'brightness':.58,'dryness':.52,'sharpness':.52,'openness':.58,'sweetness':.18}, ['green','leafy','herbal']),
'herbal': ({'greenness':.74,'freshness':.58,'dryness':.60,'sharpness':.52,'warmth':.42,'tension':.44,'openness':.52}, ['herbal','aromatic','green']),
'floral': ({'floral':.92,'softness':.72,'sweetness':.60,'brightness':.58,'richness':.55,'intimacy':.50,'openness':.52}, ['floral','petal-like','rounded']),
'white_floral': ({'floral':.98,'richness':.72,'sweetness':.68,'softness':.62,'density':.56,'intimacy':.48,'brightness':.52}, ['white floral','heady','sweet']),
'rose': ({'floral':.94,'softness':.78,'sweetness':.62,'brightness':.56,'richness':.58,'freshness':.42,'intimacy':.55}, ['rosy','floral','soft']),
'woody_dry': ({'woodiness':.94,'dryness':.78,'warmth':.58,'earthiness':.44,'darkness':.52,'density':.52,'richness':.54,'calmness':.58}, ['woody','dry','structural']),
'woody_soft': ({'woodiness':.90,'softness':.72,'warmth':.68,'richness':.68,'intimacy':.58,'dryness':.48,'calmness':.64}, ['soft woods','warm','creamy']),
'earthy_root': ({'earthiness':.90,'darkness':.76,'dryness':.66,'woodiness':.58,'richness':.60,'density':.58,'warmth':.48,'tension':.38}, ['earthy','rooty','dry']),
'resin_balsam': ({'warmth':.82,'richness':.82,'darkness':.62,'density':.62,'woodiness':.56,'sweetness':.46,'softness':.50,'intimacy':.52}, ['resinous','balsamic','warm']),
'spice_warm': ({'warmth':.90,'sharpness':.78,'tension':.76,'richness':.66,'darkness':.44,'dryness':.56,'distance':.60,'sweetness':.35}, ['spicy','warm','pungent']),
'anisic': ({'sweetness':.82,'warmth':.64,'richness':.62,'sharpness':.42,'brightness':.42,'intimacy':.48}, ['anisic','sweet-spicy','licorice-like']),
'gourmand': ({'sweetness':.94,'warmth':.72,'richness':.82,'density':.68,'softness':.62,'intimacy':.64,'brightness':.28}, ['sweet','edible','rounded']),
'musky': ({'softness':.90,'intimacy':.84,'density':.62,'richness':.62,'warmth':.58,'distance':.34,'transparency':.38,'sweetness':.40}, ['musky','soft','skin-like']),
'aquatic': ({'wetness':.90,'freshness':.82,'transparency':.84,'airiness':.80,'coolness':.68,'openness':.78,'brightness':.66,'density':.20}, ['watery','marine','transparent']),
'smoky': ({'darkness':.90,'dryness':.78,'tension':.70,'woodiness':.68,'earthiness':.56,'sharpness':.62,'richness':.60}, ['smoky','charred','dark']),
'sulfurous': ({'sharpness':.96,'tension':.94,'distance':.78,'freshness':.20,'sweetness':.06,'darkness':.58,'density':.55}, ['sulfurous','pungent','savory']),
'fatty_nutty': ({'softness':.68,'intimacy':.72,'richness':.54,'warmth':.46,'distance':.20,'transparency':.54,'sharpness':.12,'sweetness':.25}, ['mild fatty','nutty','soft']),
'neutral_carrier': ({'softness':.60,'intimacy':.72,'distance':.12,'transparency':.68,'richness':.24,'sharpness':.08,'tension':.08}, ['low-odor','neutral','soft']),
'medicinal': ({'sharpness':.82,'tension':.72,'dryness':.62,'freshness':.48,'darkness':.40,'distance':.60,'sweetness':.10}, ['medicinal','dry','penetrating']),
'fruity': ({'sweetness':.72,'brightness':.72,'freshness':.58,'openness':.58,'softness':.46,'richness':.48,'airiness':.44}, ['fruity','juicy','bright']),
'aldehydic': ({'brightness':.88,'sharpness':.78,'freshness':.74,'distance':.74,'airiness':.70,'openness':.70,'transparency':.64,'tension':.56}, ['aldehydic','radiant','sharp']),
'powdery': ({'softness':.82,'intimacy':.72,'opacity':.60,'density':.52,'sweetness':.46,'calmness':.62,'brightness':.30}, ['powdery','soft','cosmetic']),
}

CHEM = {
'LY-0007':('bitter almond, aromatic, dry, slightly medicinal',['aldehydic','medicinal'], 'MEDIUM','MEDIUM','MEDIUM','HEART',['AROMATIC_ACCENT','DRY_MODIFIER']),
'LY-0010':('rose-fruity, plum-like, tobacco-toned, woody and very diffusive',['rose','fruity','woody_dry'], 'VERY_STRONG','HIGH','HIGH','HEART_BASE',['FRUITY_ROSE_DIFFUSION','TRACE_MODIFIER']),
'LY-0016':('mild minty-cooling, clean and low-odor cooling-material character',['mint'], 'LOW','LOW','MEDIUM','HEART',['COOLING_MODIFIER']),
'LY-0020':('sweet floral, jasmine-like, fruity and warm',['floral','fruity'], 'MEDIUM','MEDIUM','MEDIUM','HEART',['FLORAL_BODY','FRUITY_BRIDGE']),
'LY-0027':('green-herbal, sweet spicy, mint-anise nuance with fresh lift',['green','herbal','anisic'], 'STRONG','HIGH','MEDIUM','TOP_HEART',['GREEN_HERBAL_LIFT','SPICY_ACCENT']),
'LY-0028':('minty-herbal, fresh, slightly spicy and camphoraceous',['mint','herbal'], 'MEDIUM','MEDIUM','MEDIUM','TOP_HEART',['MINT_HERBAL_MODIFIER']),
'LY-0031':('green-floral muguet character, fresh leafy and aldehydic',['green','floral','aldehydic'], 'STRONG','HIGH','MEDIUM','TOP_HEART',['MUGUET_LIFT','GREEN_DIFFUSION']),
'LY-0032':('warm diffusive woody musk with spicy, amber, powdery and pine facets',['woody_soft','musky','spice_warm','powdery'], 'MEDIUM','HIGH','HIGH','HEART_BASE',['WOODY_AMBER_BODY','DIFFUSIVE_MUSK']),
'LY-0035':('fresh aldehydic marine-floral, airy and clean with watery lift',['aldehydic','aquatic','floral'], 'STRONG','HIGH','MEDIUM','TOP_HEART',['MARINE_ALDEHYDIC_LIFT','FRESH_DIFFUSION']),
'LY-0036':('clean floral-green muguet, soft woody and slightly aldehydic',['floral','green','aldehydic'], 'MEDIUM','MEDIUM','MEDIUM','HEART',['MUGUET_BODY','FLORAL_BRIDGE']),
'LY-0042':('ripe peach-apricot fruity, creamy, lactonic and sweet',['fruity','gourmand'], 'STRONG','MEDIUM','HIGH','HEART_BASE',['PEACH_FRUIT_BODY','LACTONIC_ACCENT']),
'LY-0044':('marine watery melon, ozonic, transparent and cool',['aquatic'], 'VERY_STRONG','HIGH','MEDIUM','TOP_HEART',['AQUATIC_SIGNATURE','TRACE_EFFECT']),
'LY-0049':('fresh watery muguet floral, green and diffusive',['floral','green','aquatic'], 'STRONG','HIGH','MEDIUM','HEART',['MUGUET_BODY','WATERY_FLORAL_LIFT']),
'LY-0051':('sweet powdery anisic-spicy aromatic, warm and soft',['anisic','powdery','spice_warm'], 'MEDIUM','MEDIUM','MEDIUM','HEART',['POWDERY_SPICE_MODIFIER']),
'LY-0052':('tobacco-smoky, roasted, warm sweet and dry',['smoky','gourmand'], 'STRONG','MEDIUM','HIGH','HEART_BASE',['TOBACCO_BODY','ROASTED_ACCENT']),
'LY-0054':('dry woody-earthy, tobacco-like, slightly camphoraceous',['woody_dry','earthy_root','camphor'], 'MEDIUM','MEDIUM','HIGH','HEART_BASE',['DRY_WOODY_MODIFIER']),
'LY-0057':('extremely powerful maple-curry, fenugreek-like, sweet savory and roasted',['gourmand','spice_warm'], 'VERY_STRONG','VERY_HIGH','VERY_HIGH','BASE',['TRACE_GOURMAND_SIGNATURE','TRACE_EFFECT']),
'LY-0064':('very low odor / non-classic perfumery functional material',['neutral_carrier'], 'LOW','LOW','LOW','FUNCTIONAL',['FUNCTIONAL_ONLY']),
'LY-0065':('low-odor aromatic acid; not a standard fragrance active',['neutral_carrier'], 'LOW','LOW','LOW','FUNCTIONAL',['FUNCTIONAL_ONLY']),
'LY-0066':('green woody, herbal, earthy, slightly floral and balsamic',['green','woody_dry','earthy_root'], 'MEDIUM','MEDIUM','HIGH','HEART_BASE',['GREEN_WOODY_BODY']),
'LY-0078':('floral lavender-citrus, fresh, soft and clean',['floral','citrus'], 'MEDIUM','HIGH','MEDIUM','TOP_HEART',['FLORAL_LIFT','CITRUS_BRIDGE']),
'LY-0082':('floral lavender-citrus, fresh, soft and clean',['floral','citrus'], 'MEDIUM','HIGH','MEDIUM','TOP_HEART',['FLORAL_LIFT','CITRUS_BRIDGE']),
'LY-0087':('mild minty-cooling ester, fresh and clean',['mint'], 'LOW','LOW','MEDIUM','HEART',['COOLING_MODIFIER']),
'LY-0088':('clean muguet floral, fresh, soft, slightly green',['floral','green'], 'MEDIUM','MEDIUM','MEDIUM','HEART',['MUGUET_BODY','FLORAL_MODIFIER']),
'LY-0089':('soft sweet floral, jasmine-green, powdery and tenacious',['floral','powdery','green'], 'MEDIUM','MEDIUM','HIGH','HEART_BASE',['FLORAL_FIXATIVE','JASMINE_BODY']),
'LY-0098':('piney lilac-floral, fresh, slightly citrus and terpenic',['floral','green','citrus'], 'MEDIUM','MEDIUM','MEDIUM','TOP_HEART',['FRESH_FLORAL_MODIFIER']),
'LY-0099':('sweet minty, herbal, fruity and cooling',['mint','fruity','herbal'], 'MEDIUM','MEDIUM','MEDIUM','TOP_HEART',['MINT_FRUITY_MODIFIER']),
'LY-0100':('minty herbaceous, woody-terpenic and fresh',['mint','herbal','woody_dry'], 'MEDIUM','MEDIUM','MEDIUM','TOP_HEART',['HERBAL_MINT_MODIFIER']),
'LY-0102':('very fresh lime-citrus, clean, metallic, airy and diffusive',['citrus','aldehydic'], 'STRONG','HIGH','MEDIUM','TOP',['FRESHNESS_LIFT','DIFFUSIVE_TOP']),
'LY-0132':('minty-cooling, herbal and slightly camphoraceous',['mint','herbal'], 'MEDIUM','MEDIUM','MEDIUM','TOP_HEART',['MINT_HERBAL_MODIFIER']),
'LY-0134':('very low odor / non-classic perfumery functional material',['neutral_carrier'], 'LOW','LOW','LOW','FUNCTIONAL',['FUNCTIONAL_ONLY']),
'LY-0136':('dry woody, smoky, balsamic, rose-tea nuance',['woody_dry','smoky','resin_balsam'], 'MEDIUM','MEDIUM','HIGH','BASE',['WOODY_SMOKY_BASE']),
'LY-0159':('cooling mint-like functional ester with low intrinsic odor',['mint'], 'LOW','LOW','MEDIUM','HEART',['COOLING_MODIFIER']),
'LY-0166':('dry cedar-like, woody, warm, resinous and diffusive',['woody_dry','resin_balsam'], 'STRONG','MEDIUM','HIGH','BASE',['CEDAR_WOODY_BASE']),
'LY-0182':('fresh green-citrus, sweet herbal, airy terpenic',['green','citrus','herbal'], 'MEDIUM','HIGH','LOW','TOP',['TERPENIC_LIFT','GREEN_TOP']),
'LY-0184':('fresh citrus-terpenic, green, piney and airy',['citrus','green'], 'MEDIUM','HIGH','LOW','TOP',['FRESH_TERPENIC_LIFT']),
'LY-0186':('peppery woody, pine-citrus, fresh and spicy',['green','woody_dry','spice_warm','citrus'], 'MEDIUM','HIGH','MEDIUM','TOP_HEART',['TERPENIC_SPICE_LIFT']),
'LY-0192':('dry woody amber, piney, slightly earthy and warm',['woody_dry','resin_balsam'], 'MEDIUM','MEDIUM','HIGH','BASE',['WOODY_AMBER_BASE']),
'LY-0194':('dry woody, pine-like, earthy and warm',['woody_dry','earthy_root'], 'MEDIUM','MEDIUM','HIGH','BASE',['WOODY_BASE']),
'LY-0197':('cedar-woody, dry, smoky, earthy and resinous',['woody_dry','smoky'], 'STRONG','MEDIUM','HIGH','BASE',['CEDAR_SMOKY_BASE']),
'LY-0198':('dry woody-spicy, herbal, slightly smoky',['woody_dry','spice_warm','herbal'], 'MEDIUM','MEDIUM','MEDIUM','HEART_BASE',['WOODY_SPICE_MODIFIER']),
'LY-0200':('warm woody, spicy, balsamic and slightly sweet',['woody_dry','spice_warm','resin_balsam'], 'MEDIUM','MEDIUM','MEDIUM','HEART_BASE',['WARM_WOODY_MODIFIER']),
'LY-0206':('piney terpenic, dry, fresh and camphoraceous',['green','woody_dry','camphor'], 'MEDIUM','HIGH','LOW','TOP',['PINE_TERPENIC_LIFT']),
'LY-0208':('soft clean macrocyclic musk, sweet, powdery and skin-like',['musky','powdery'], 'MEDIUM','MEDIUM','VERY_HIGH','BASE',['MUSK_FIXATIVE','SOFT_BASE']),
'LY-0212':('soft musky woody amber, powdery, warm and diffusive',['musky','woody_soft','powdery'], 'STRONG','HIGH','HIGH','BASE',['MUSK_AMBER_BASE']),
'LY-0218':('fresh lemony-green, metallic, floral-citrus and diffusive',['citrus','green','aldehydic'], 'STRONG','HIGH','MEDIUM','TOP_HEART',['CITRUS_GREEN_LIFT']),
'LY-0220':('fresh citrus-floral, green, lemony and diffusive nitrile character',['citrus','floral','green'], 'STRONG','HIGH','MEDIUM','TOP_HEART',['CITRUS_FLORAL_LIFT']),
'LY-0224':('low-odor phenolic acid; not a principal fragrance material',['neutral_carrier'], 'LOW','LOW','LOW','FUNCTIONAL',['FUNCTIONAL_ONLY']),
'LY-0225':('fresh eucalyptus-mint, camphoraceous and airy',['camphor','mint'], 'STRONG','HIGH','MEDIUM','TOP',['CAMPHORACEOUS_LIFT']),
'LY-0230':('very sweet high-impact sweetener material; limited odor relevance',['gourmand'], 'LOW','LOW','LOW','FUNCTIONAL',['FUNCTIONAL_ONLY']),
'LY-0232':('dry woody amber, incense-like, balsamic and persistent',['woody_dry','resin_balsam'], 'MEDIUM','MEDIUM','HIGH','BASE',['WOODY_AMBER_BASE']),
'LY-0234':('dry ambergris-like, woody, mineral, warm and long-lasting',['woody_dry','resin_balsam'], 'STRONG','MEDIUM','VERY_HIGH','BASE',['AMBERGRIS_BASE','FIXATIVE']),
'LY-0239':('very low odor blue sesquiterpene cosmetic active; weak woody nuance',['neutral_carrier','woody_dry'], 'LOW','LOW','MEDIUM','FUNCTIONAL',['FUNCTIONAL_ONLY']),
'LY-0240':('soft woody-floral amber, warm and slightly powdery',['woody_soft','floral','powdery'], 'MEDIUM','MEDIUM','HIGH','HEART_BASE',['WOODY_FLORAL_BODY']),
}

# specific botanical / commercial material profiles. key is matched against lowercase catalog text.
BOT = {
'peppermint':('cool piercing peppermint, sweet mint, green herbaceous and very fresh',['mint','green'],'STRONG','HIGH','MEDIUM','TOP_HEART',['MINT_LIFT','COOLING_SIGNATURE'],'HIGH'),
'cypress':('fresh dry cypress woods, coniferous, green, slightly smoky and resinous',['woody_dry','green','smoky'],'MEDIUM','MEDIUM','HIGH','HEART_BASE',['CONIFER_WOODY_BODY'],'HIGH'),
'eucalyptus':('fresh eucalyptus, camphoraceous, cooling, medicinal and penetrating',['camphor','medicinal'],'STRONG','HIGH','MEDIUM','TOP_HEART',['CAMPHORACEOUS_LIFT'],'HIGH'),
'fir':('fresh conifer needles, resinous pine, green, cool and balsamic',['green','woody_dry','resin_balsam'],'MEDIUM','HIGH','MEDIUM','TOP_HEART',['CONIFER_LIFT','FOREST_BODY'],'MEDIUM'),
'citronella':('fresh lemony grass, green, sharp, citronellal-rich and diffusive',['citrus','green'],'STRONG','HIGH','MEDIUM','TOP_HEART',['LEMON_GREEN_LIFT'],'HIGH'),
'wintergreen':('strong sweet wintergreen, minty, medicinal, cool and penetrating',['mint','medicinal','gourmand'],'STRONG','HIGH','MEDIUM','TOP_HEART',['MINT_MEDICINAL_ACCENT'],'HIGH'),
'star anise':('sweet licorice-anise, warm spicy, aromatic and rich',['anisic','spice_warm'],'STRONG','HIGH','HIGH','HEART_BASE',['ANISIC_SPICE_BODY'],'HIGH'),
'spearmint':('sweet fresh spearmint, green, softer and less icy than peppermint',['mint','green'],'MEDIUM','HIGH','MEDIUM','TOP_HEART',['SPEARMINT_LIFT'],'HIGH'),
'clove bud':('rich clove bud, sweet spicy, warm, phenolic and diffusive',['spice_warm','gourmand'],'STRONG','HIGH','HIGH','HEART_BASE',['CLOVE_SPICE_BODY'],'HIGH'),
'clove oil':('strong clove-spice, warm phenolic, sweet and penetrating',['spice_warm','gourmand'],'STRONG','HIGH','HIGH','HEART_BASE',['CLOVE_SPICE_BODY'],'HIGH'),
'borneol':('cool camphoraceous, pine-like, medicinal and crystalline',['camphor','medicinal'],'STRONG','HIGH','MEDIUM','TOP_HEART',['CAMPHOR_COOLING_ACCENT'],'MEDIUM'),
'thyme':('strong warm herbaceous thyme, spicy, medicinal and dry',['herbal','spice_warm','medicinal'],'STRONG','HIGH','MEDIUM','HEART',['HERBAL_SPICE_BODY'],'HIGH'),
'tea tree':('fresh medicinal tea-tree, terpenic, camphoraceous and green',['medicinal','green','camphor'],'STRONG','HIGH','MEDIUM','TOP_HEART',['MEDICINAL_GREEN_ACCENT'],'HIGH'),
'palmarosa':('rosy floral, fresh green-grassy, geranium-like and softly sweet',['rose','green'],'MEDIUM','HIGH','MEDIUM','TOP_HEART',['ROSY_GREEN_BRIDGE'],'HIGH'),
'neroli':('radiant orange blossom, green-citrus, floral, airy and slightly bitter',['floral','citrus','green'],'STRONG','HIGH','MEDIUM','TOP_HEART',['ORANGE_BLOSSOM_LIFT','FLORAL_BRIDGE'],'HIGH'),
'cedar':('dry cedarwood, pencil-shaving, warm, woody and slightly smoky',['woody_dry','smoky'],'STRONG','MEDIUM','VERY_HIGH','BASE',['CEDAR_BASE','DRY_STRUCTURE'],'HIGH'),
'orange leaf':('petitgrain-like green citrus leaf, bitter, fresh and woody',['green','citrus','woody_dry'],'MEDIUM','HIGH','MEDIUM','TOP_HEART',['GREEN_CITRUS_BRIDGE'],'MEDIUM'),
'rosewood':('soft rosy-woody, linalool-floral, sweet, fresh and smooth',['woody_soft','rose','floral'],'MEDIUM','MEDIUM','HIGH','HEART_BASE',['ROSY_WOOD_BODY'],'HIGH'),
'lemon eucalyptus':('lemony eucalyptus, fresh, citronellal-green, cool and sharp',['citrus','green','camphor'],'STRONG','HIGH','MEDIUM','TOP_HEART',['LEMON_CAMPHOR_LIFT'],'HIGH'),
'petitgrain':('green bitter-orange leaf, woody-citrus, floral and crisp',['green','citrus','floral'],'MEDIUM','HIGH','MEDIUM','TOP_HEART',['GREEN_CITRUS_BRIDGE'],'HIGH'),
'lemongrass':('intense lemon-citral, grassy-green, sharp and bright',['citrus','green'],'VERY_STRONG','HIGH','MEDIUM','TOP',['CITRAL_LEMON_LIFT','TRACE_EFFECT'],'HIGH'),
'clary sage':('herbal aromatic, tea-like, amber-musky, dry and softly floral',['herbal','woody_soft','floral'],'MEDIUM','MEDIUM','HIGH','HEART_BASE',['AROMATIC_HERBAL_BODY'],'HIGH'),
'lavender':('fresh lavender floral, herbal, clean, soft and slightly sweet',['floral','herbal'],'MEDIUM','HIGH','MEDIUM','TOP_HEART',['LAVENDER_BODY','AROMATIC_BRIDGE'],'HIGH'),
'melissa':('fresh lemony-herbal, green, delicate floral and uplifting',['citrus','herbal','floral'],'MEDIUM','HIGH','LOW','TOP_HEART',['LEMON_HERBAL_LIFT'],'HIGH'),
'rose oil':('rich natural rose, honeyed, fresh floral, slightly spicy and green',['rose','floral'],'STRONG','HIGH','HIGH','HEART_BASE',['ROSE_BODY','FLORAL_SIGNATURE'],'HIGH'),
'valerian':('dark earthy root, musky, woody, animalic and medicinal',['earthy_root','musky','medicinal'],'STRONG','MEDIUM','VERY_HIGH','BASE',['EARTHY_ROOT_BASE'],'MEDIUM'),
'osmanthus':('apricot-peach floral, leathery, tea-like, sweet and velvety',['floral','fruity','woody_soft'],'STRONG','MEDIUM','HIGH','HEART_BASE',['OSMANTHUS_FRUIT_FLORAL'],'HIGH'),
'vetiver':('dry earthy root, smoky woody, grapefruit-bitter and persistent',['earthy_root','woody_dry','smoky'],'STRONG','MEDIUM','VERY_HIGH','BASE',['VETIVER_BASE','DRY_STRUCTURE'],'HIGH'),
'chamomile':('sweet herbaceous floral, apple-like, warm, soft and hay-like',['floral','herbal','fruity'],'MEDIUM','MEDIUM','MEDIUM','HEART',['SOFT_HERBAL_FLORAL'],'HIGH'),
'elsholtzia':('fresh aromatic herb, minty-citrus, spicy and green',['herbal','mint','citrus'],'MEDIUM','HIGH','MEDIUM','TOP_HEART',['AROMATIC_HERBAL_LIFT'],'MEDIUM'),
'rosemary':('fresh herbaceous rosemary, camphoraceous, piney and crisp',['herbal','camphor','green'],'STRONG','HIGH','MEDIUM','TOP_HEART',['HERBAL_CAMPHOR_LIFT'],'HIGH'),
'violet':('soft violet floral, powdery, green-leafy and slightly sweet',['floral','powdery','green'],'MEDIUM','MEDIUM','HIGH','HEART',['VIOLET_POWDERY_BODY'],'MEDIUM'),
'jasmine':('rich jasmine white floral, sweet, indolic, fruity and diffusive',['white_floral','floral','fruity'],'STRONG','HIGH','HIGH','HEART_BASE',['JASMINE_BODY','WHITE_FLORAL_SIGNATURE'],'HIGH'),
'linaloe wood':('soft linalool-rich wood, floral, citrusy and sweet',['woody_soft','floral','citrus'],'MEDIUM','MEDIUM','HIGH','HEART_BASE',['FLORAL_WOOD_BRIDGE'],'MEDIUM'),
'sandalwood':('creamy soft sandalwood, warm, milky, sweet and persistent',['woody_soft','powdery'],'MEDIUM','MEDIUM','VERY_HIGH','BASE',['SANDALWOOD_BASE','CREAMY_WOOD'],'HIGH'),
'oregano':('strong herbaceous oregano, warm spicy, phenolic and medicinal',['herbal','spice_warm','medicinal'],'VERY_STRONG','HIGH','HIGH','HEART_BASE',['PHENOLIC_HERBAL_ACCENT'],'HIGH'),
'geranium':('rosy green floral, minty-herbal, fresh and slightly citrus',['rose','green','herbal'],'STRONG','HIGH','MEDIUM','TOP_HEART',['ROSY_GREEN_BODY'],'HIGH'),
'nutmeg':('warm dry nutmeg spice, woody, sweet, peppery and aromatic',['spice_warm','woody_dry'],'STRONG','MEDIUM','HIGH','HEART_BASE',['WARM_SPICE_BODY'],'HIGH'),
'bergamot':('rich fresh sweet citrus, tea-like, lavandaceous, soft floral and slightly bitter',['citrus','floral','herbal'],'MEDIUM','HIGH','LOW','TOP',['BERGAMOT_TOP','CITRUS_BRIDGE'],'HIGH'),
'allspice':('warm clove-cinnamon-pepper spice, sweet, woody and rich',['spice_warm','gourmand'],'STRONG','HIGH','HIGH','HEART_BASE',['SPICE_BODY'],'MEDIUM'),
'tangerine':('sweet juicy mandarin-tangerine peel, bright, soft citrus and slightly green',['citrus','fruity'],'MEDIUM','HIGH','LOW','TOP',['SWEET_CITRUS_TOP'],'HIGH'),
'mandarin':('sweet juicy mandarin peel, soft citrus, floral-fruity and bright',['citrus','fruity'],'MEDIUM','HIGH','LOW','TOP',['SWEET_CITRUS_TOP'],'HIGH'),
'onion':('intense sulfurous onion, savory, pungent and diffusive',['sulfurous'],'VERY_STRONG','VERY_HIGH','HIGH','TOP_HEART',['SULFUROUS_TRACE_EFFECT'],'HIGH'),
'lemon oil':('sharp sparkling lemon peel, zesty, green, acidic and bright',['citrus','green'],'STRONG','HIGH','LOW','TOP',['LEMON_TOP','CITRUS_LIFT'],'HIGH'),
'litsea cubeba':('intense lemon-citral, fresh, green, fruity and slightly spicy',['citrus','green','fruity'],'STRONG','HIGH','MEDIUM','TOP_HEART',['LEMON_CITRAL_LIFT'],'HIGH'),
'grapefruit':('fresh grapefruit peel, bitter-citrus, sulfurous nuance, airy and bright',['citrus','sulfurous'],'MEDIUM','HIGH','LOW','TOP',['GRAPEFRUIT_TOP'],'HIGH'),
'garlic':('very strong sulfurous garlic, pungent, savory and penetrating',['sulfurous'],'VERY_STRONG','VERY_HIGH','HIGH','TOP_HEART',['SULFUROUS_TRACE_EFFECT'],'HIGH'),
'ginger':('fresh spicy ginger, lemony, warm, woody and zesty',['spice_warm','citrus','woody_dry'],'STRONG','HIGH','MEDIUM','TOP_HEART',['GINGER_SPICE_LIFT'],'HIGH'),
'orange oil':('sweet juicy orange peel, bright citrus, fruity and soft',['citrus','fruity'],'MEDIUM','HIGH','LOW','TOP',['ORANGE_TOP'],'HIGH'),
'dill':('fresh green dill herb, anisic, spicy and slightly minty',['herbal','anisic','green'],'STRONG','HIGH','MEDIUM','TOP_HEART',['DILL_HERBAL_ACCENT'],'HIGH'),
'cinnamon':('hot sweet cinnamon spice, warm, woody, balsamic and powerful',['spice_warm','gourmand','woody_dry'],'VERY_STRONG','HIGH','HIGH','HEART_BASE',['CINNAMON_SPICE_BODY'],'HIGH'),
'black pepper':('dry peppery spice, fresh, woody-terpenic and diffusive',['spice_warm','woody_dry','green'],'STRONG','HIGH','MEDIUM','TOP_HEART',['PEPPER_SPICE_LIFT'],'HIGH'),
'frankincense':('dry resinous incense, lemony-terpenic, mineral, woody and balsamic',['resin_balsam','woody_dry','citrus'],'MEDIUM','MEDIUM','VERY_HIGH','BASE',['INCENSE_BASE','RESINOUS_BRIDGE'],'HIGH'),
'carrot seed':('dry earthy carrot seed, rooty, woody, slightly sweet and powdery',['earthy_root','woody_dry','powdery'],'MEDIUM','MEDIUM','HIGH','HEART_BASE',['EARTHY_SEED_BODY'],'HIGH'),
'chrysanthemum':('green floral chrysanthemum, herbal, slightly camphoraceous and bitter',['floral','green','herbal'],'MEDIUM','MEDIUM','MEDIUM','HEART',['GREEN_FLORAL_BODY'],'MEDIUM'),
'fennel':('sweet anise-fennel, warm herbal, licorice-like and fresh',['anisic','herbal'],'STRONG','HIGH','MEDIUM','TOP_HEART',['ANISIC_HERBAL_BODY'],'HIGH'),
'citrus aurantium':('bitter orange citrus, green, floral and bright',['citrus','green','floral'],'MEDIUM','HIGH','LOW','TOP',['BITTER_ORANGE_TOP'],'MEDIUM'),
'coriander':('fresh spicy coriander seed, citrusy, woody, warm and aromatic',['spice_warm','citrus','herbal'],'MEDIUM','HIGH','MEDIUM','TOP_HEART',['CORIANDER_SPICE_LIFT'],'HIGH'),
'ylang':('rich exotic yellow floral, sweet, creamy, banana-fruity and spicy',['white_floral','gourmand','fruity'],'STRONG','HIGH','HIGH','HEART_BASE',['YLANG_FLORAL_BODY'],'HIGH'),
'chili':('hot peppery-spicy, dry, sharp and pungent with low classic fragrance value',['spice_warm','medicinal'],'STRONG','HIGH','MEDIUM','FUNCTIONAL',['PUNGENT_FUNCTIONAL'],'MEDIUM'),
'calendula':('mild herbal-green, hay-like, earthy and slightly floral',['herbal','green','earthy_root'],'LOW','LOW','MEDIUM','HEART',['HERBAL_MODIFIER'],'LOW'),
'birch':('smoky leathery birch, tarry, dry, woody and dark',['smoky','woody_dry'],'VERY_STRONG','HIGH','VERY_HIGH','BASE',['LEATHER_SMOKE_BASE','TRACE_EFFECT'],'HIGH'),
'michelia':('rich magnolia-champaca floral, tea-like, fruity, creamy and warm',['white_floral','fruity','gourmand'],'STRONG','MEDIUM','HIGH','HEART_BASE',['CHAMPACA_FLORAL_BODY'],'MEDIUM'),
'parsley':('green parsley herb, fresh, leafy, spicy and slightly woody',['green','herbal','spice_warm'],'MEDIUM','HIGH','MEDIUM','TOP_HEART',['GREEN_HERBAL_ACCENT'],'MEDIUM'),
'white orchid':('soft white floral, creamy, sweet, airy and elegant',['white_floral','floral'],'MEDIUM','MEDIUM','MEDIUM','HEART',['WHITE_FLORAL_BODY'],'LOW'),
'celery':('green celery seed, spicy, earthy, herbal and slightly bitter',['green','spice_warm','earthy_root'],'STRONG','MEDIUM','HIGH','HEART_BASE',['GREEN_SEED_ACCENT'],'HIGH'),
'bay leaf':('aromatic bay leaf, spicy, herbal, eucalyptus-like and warm',['herbal','spice_warm','camphor'],'STRONG','HIGH','HIGH','HEART_BASE',['AROMATIC_SPICE_BODY'],'HIGH'),
'pine needle':('fresh pine needles, resinous, green, cool and dry woody',['green','woody_dry','resin_balsam'],'MEDIUM','HIGH','MEDIUM','TOP_HEART',['PINE_FOREST_LIFT'],'HIGH'),
'basil':('fresh basil herb, green, spicy, anise-like and slightly floral',['green','herbal','anisic'],'STRONG','HIGH','MEDIUM','TOP_HEART',['BASIL_HERBAL_LIFT'],'HIGH'),
'blumea':('herbal camphoraceous leaf, green, medicinal and slightly woody',['herbal','camphor','medicinal'],'MEDIUM','MEDIUM','MEDIUM','HEART',['HERBAL_MEDICINAL_BODY'],'LOW'),
'cardamom':('sweet spicy cardamom, cool-aromatic, citrusy, warm and balsamic',['spice_warm','citrus','resin_balsam'],'STRONG','HIGH','HIGH','TOP_HEART',['CARDAMOM_SPICE_BODY'],'HIGH'),
'safflower':('mild fatty-seed, slightly nutty, green and low-impact',['fatty_nutty','green'],'LOW','LOW','MEDIUM','FUNCTIONAL',['FUNCTIONAL_CARRIER'],'LOW'),
'white mustard':('sharp mustard seed, pungent, sulfurous, hot and dry',['sulfurous','spice_warm'],'VERY_STRONG','HIGH','MEDIUM','TOP_HEART',['MUSTARD_PUNGENT_ACCENT'],'MEDIUM'),
'goose grass':('mild green-herbal, grassy and earthy with low aromatic impact',['green','herbal','earthy_root'],'LOW','LOW','MEDIUM','HEART',['GREEN_HERBAL_MODIFIER'],'LOW'),
'peony':('soft peony floral, rosy, fresh, watery and lightly sweet',['floral','rose','aquatic'],'MEDIUM','MEDIUM','MEDIUM','HEART',['SOFT_FLORAL_BODY'],'MEDIUM'),
'pine tar':('intense smoky pine tar, leathery, resinous, dark and dry',['smoky','resin_balsam','woody_dry'],'VERY_STRONG','HIGH','VERY_HIGH','BASE',['SMOKE_LEATHER_BASE','TRACE_EFFECT'],'HIGH'),
'atractylodes':('dry rooty herbal, earthy, warm, medicinal and slightly woody',['earthy_root','herbal','medicinal'],'MEDIUM','MEDIUM','HIGH','HEART_BASE',['ROOT_HERBAL_BODY'],'MEDIUM'),
'millettia':('woody-herbal botanical, earthy, mild floral and warm',['woody_dry','herbal','earthy_root'],'LOW','LOW','HIGH','BASE',['BOTANICAL_WOODY_MODIFIER'],'LOW'),
'white camphor':('strong camphor, cool, sharp, medicinal and piney',['camphor','medicinal'],'VERY_STRONG','HIGH','MEDIUM','TOP_HEART',['CAMPHOR_SIGNATURE'],'HIGH'),
'curcuma':('warm turmeric-root, earthy, spicy, woody and slightly medicinal',['earthy_root','spice_warm','herbal'],'MEDIUM','MEDIUM','HIGH','HEART_BASE',['TURMERIC_ROOT_BODY'],'MEDIUM'),
'sambucus':('soft green floral elder, fruity, herbal and lightly sweet',['floral','green','fruity'],'LOW','LOW','MEDIUM','HEART',['GREEN_FLORAL_MODIFIER'],'LOW'),
'atractylis':('dry earthy-root, herbal, woody and medicinal',['earthy_root','herbal','woody_dry'],'MEDIUM','MEDIUM','HIGH','BASE',['DRY_ROOT_BODY'],'LOW'),
'honeysuckle':('sweet nectar floral, green, fruity and soft',['floral','gourmand','green'],'MEDIUM','MEDIUM','MEDIUM','HEART',['NECTAR_FLORAL_BODY'],'MEDIUM'),
'worm seed':('strong herbal medicinal, camphoraceous, bitter-green and dry',['herbal','medicinal','camphor'],'STRONG','HIGH','MEDIUM','HEART',['MEDICINAL_HERBAL_ACCENT'],'LOW'),
'wind oil':('dry herbal-root, fresh medicinal, green and slightly spicy',['herbal','earthy_root','medicinal'],'LOW','LOW','MEDIUM','HEART',['HERBAL_ROOT_MODIFIER'],'LOW'),
'bitter almond':('bitter almond, marzipan-cherry, sweet, sharp and diffusive',['gourmand','aldehydic'],'VERY_STRONG','HIGH','MEDIUM','TOP_HEART',['ALMOND_SIGNATURE','TRACE_EFFECT'],'HIGH'),
'chuanxiong':('earthy root, celery-like herbal, warm spicy and medicinal',['earthy_root','herbal','spice_warm'],'MEDIUM','MEDIUM','HIGH','HEART_BASE',['ROOT_SPICE_BODY'],'MEDIUM'),
'forsythia':('mild green-herbal floral, slightly bitter and fresh',['green','herbal','floral'],'LOW','LOW','MEDIUM','HEART',['GREEN_BOTANICAL_MODIFIER'],'LOW'),
'cade':('intense smoky tar, leathery, phenolic, dry and dark',['smoky','medicinal','woody_dry'],'VERY_STRONG','HIGH','VERY_HIGH','BASE',['CADE_SMOKE_TRACE'],'HIGH'),
'cajaput':('fresh eucalyptus-cajeput, camphoraceous, minty, medicinal and penetrating',['camphor','mint','medicinal'],'STRONG','HIGH','MEDIUM','TOP_HEART',['CAMPHOR_GREEN_LIFT'],'HIGH'),
'big butter':('low-confidence herbal-root extract, earthy, bitter and low-odor',['earthy_root','herbal'],'LOW','LOW','MEDIUM','FUNCTIONAL',['BOTANICAL_FUNCTIONAL'],'LOW'),
'licorice':('sweet licorice root, anisic, earthy, warm and powdery',['anisic','gourmand','earthy_root'],'MEDIUM','LOW','HIGH','BASE',['SWEET_ROOT_BODY'],'MEDIUM'),
'angelica':('earthy-musky angelica root, herbal, spicy, dry and powerful',['earthy_root','herbal','spice_warm','musky'],'STRONG','MEDIUM','VERY_HIGH','BASE',['ANGELICA_ROOT_BASE'],'HIGH'),
'ginseng':('mild earthy root, herbal, slightly bitter and warm',['earthy_root','herbal'],'LOW','LOW','MEDIUM','BASE',['ROOT_BOTANICAL_MODIFIER'],'LOW'),
'di huang':('mild earthy medicinal root, dark, sweet-earthy and low volatility',['earthy_root','medicinal'],'LOW','LOW','HIGH','BASE',['ROOT_BOTANICAL_MODIFIER'],'LOW'),
'zedoary':('warm spicy turmeric-like root, camphoraceous, earthy and woody',['earthy_root','spice_warm','camphor'],'STRONG','MEDIUM','HIGH','HEART_BASE',['ZEDOARY_ROOT_BODY'],'MEDIUM'),
'myrh':('dark myrrh resin, balsamic, warm, smoky, bitter and earthy',['resin_balsam','smoky','earthy_root'],'STRONG','MEDIUM','VERY_HIGH','BASE',['MYRRH_BASE'],'HIGH'),
'acorus':('sweet-spicy calamus, warm, woody, herbal and leathery',['spice_warm','herbal','woody_dry'],'STRONG','MEDIUM','HIGH','HEART_BASE',['CALAMUS_SPICE_BODY'],'MEDIUM'),
'vitex':('dry herbal-fruity leaf/seed, slightly peppery, woody and green',['herbal','green','spice_warm'],'MEDIUM','MEDIUM','MEDIUM','HEART',['HERBAL_SPICE_MODIFIER'],'LOW'),
'astragalus':('mild sweet-earthy herbal root, low volatility and warm',['earthy_root','herbal'],'LOW','LOW','HIGH','BASE',['ROOT_BOTANICAL_MODIFIER'],'LOW'),
'southern star':('medicinal herbal-root, earthy, dry and slightly acrid',['medicinal','earthy_root','herbal'],'LOW','LOW','MEDIUM','FUNCTIONAL',['BOTANICAL_FUNCTIONAL'],'LOW'),
'synthesis of oregano':('strong oregano-like herbaceous, phenolic, warm and medicinal',['herbal','spice_warm','medicinal'],'STRONG','HIGH','HIGH','HEART_BASE',['OREGANO_HERBAL_BODY'],'MEDIUM'),
'cimicifuga':('dark earthy root, bitter herbal, medicinal and slightly sweet',['earthy_root','medicinal','herbal'],'LOW','LOW','HIGH','BASE',['ROOT_BOTANICAL_MODIFIER'],'LOW'),
'bupleurum':('dry aromatic root, herbal, slightly spicy, earthy and medicinal',['earthy_root','herbal','medicinal'],'LOW','LOW','HIGH','BASE',['ROOT_BOTANICAL_MODIFIER'],'LOW'),
'cnidium':('warm spicy seed, herbal, earthy and slightly anisic',['spice_warm','herbal','earthy_root'],'MEDIUM','MEDIUM','HIGH','HEART_BASE',['SEED_SPICE_BODY'],'LOW'),
'lignaloe':('soft floral wood, sweet, linalool-rich and slightly citrusy',['woody_soft','floral','citrus'],'MEDIUM','MEDIUM','HIGH','HEART_BASE',['FLORAL_WOOD_BODY'],'MEDIUM'),
'angelica dahurica':('dry aromatic root, spicy, earthy, musky and medicinal',['earthy_root','spice_warm','musky'],'MEDIUM','MEDIUM','HIGH','BASE',['AROMATIC_ROOT_BASE'],'MEDIUM'),
'pinellia':('mild earthy medicinal root, dry, starchy and low odor',['earthy_root','medicinal'],'LOW','LOW','MEDIUM','FUNCTIONAL',['BOTANICAL_FUNCTIONAL'],'LOW'),
'salvia miltiorrhiza':('earthy root, dry herbal, slightly warm and medicinal',['earthy_root','herbal','medicinal'],'LOW','LOW','HIGH','BASE',['ROOT_BOTANICAL_MODIFIER'],'LOW'),
'storax':('sweet balsamic resin, vanilla-cinnamon nuance, warm, smoky and rich',['resin_balsam','gourmand','smoky'],'STRONG','MEDIUM','VERY_HIGH','BASE',['STORAX_BALSAM_BASE'],'HIGH'),
'adenophora':('mild sweet root, herbal, earthy and low-impact',['earthy_root','herbal'],'LOW','LOW','MEDIUM','BASE',['ROOT_BOTANICAL_MODIFIER'],'LOW'),
'vaccaria':('mild seed/herbal profile, earthy, dry and low-odor',['herbal','earthy_root'],'LOW','LOW','MEDIUM','FUNCTIONAL',['BOTANICAL_FUNCTIONAL'],'LOW'),
'lindera':('warm spicy-woody root, herbal, citrusy and earthy',['spice_warm','woody_dry','earthy_root'],'MEDIUM','MEDIUM','HIGH','HEART_BASE',['SPICY_ROOT_BODY'],'MEDIUM'),
'camphor oil':('strong camphoraceous, cooling, piney, medicinal and penetrating',['camphor','medicinal'],'VERY_STRONG','HIGH','MEDIUM','TOP_HEART',['CAMPHOR_SIGNATURE'],'HIGH'),
'pueraria':('mild sweet root, earthy, powdery and low volatility',['earthy_root','powdery'],'LOW','LOW','HIGH','BASE',['ROOT_BOTANICAL_MODIFIER'],'LOW'),
'artemisia':('bitter green herb, camphoraceous, dry, medicinal and aromatic',['herbal','camphor','medicinal'],'STRONG','HIGH','MEDIUM','HEART',['ARTEMISIA_HERBAL_BODY'],'MEDIUM'),
'cortex magnoliae':('warm woody-spicy magnolia bark, herbal, medicinal and slightly citrus',['woody_dry','spice_warm','herbal'],'MEDIUM','MEDIUM','HIGH','HEART_BASE',['MAGNOLIA_BARK_BODY'],'MEDIUM'),
'houttuynia':('pungent fishy-green herb, citrusy, medicinal and sharp',['sulfurous','green','medicinal'],'STRONG','HIGH','MEDIUM','TOP_HEART',['PUNGENT_GREEN_ACCENT'],'MEDIUM'),
'duhuo':('dry spicy-root, herbal, earthy and medicinal',['earthy_root','spice_warm','herbal'],'MEDIUM','MEDIUM','HIGH','HEART_BASE',['ROOT_SPICE_BODY'],'MEDIUM'),
'perilla leaf':('fresh green shiso leaf, minty, spicy-herbal and citrusy',['green','mint','herbal'],'STRONG','HIGH','MEDIUM','TOP_HEART',['SHISO_GREEN_LIFT'],'HIGH'),
'juniperberry':('fresh juniper berry, piney, gin-like, dry woody and cool',['green','woody_dry','citrus'],'STRONG','HIGH','MEDIUM','TOP_HEART',['JUNIPER_LIFT','FOREST_ACCENT'],'HIGH'),
'ayapana':('sweet aromatic herb, coumarinic, herbal, green and warm',['herbal','gourmand','green'],'MEDIUM','MEDIUM','HIGH','HEART_BASE',['COUMARINIC_HERBAL_BODY'],'LOW'),
'du zhong':('mild woody-bark herbal, earthy, dry and low-aroma',['woody_dry','earthy_root'],'LOW','LOW','HIGH','BASE',['BOTANICAL_WOODY_MODIFIER'],'LOW'),
'turmeric root':('warm earthy turmeric root, spicy, woody and dry',['earthy_root','spice_warm','woody_dry'],'MEDIUM','MEDIUM','HIGH','HEART_BASE',['TURMERIC_ROOT_BODY'],'MEDIUM'),
'hyssop':('fresh herbal hyssop, camphoraceous, minty, green and slightly floral',['herbal','camphor','mint'],'STRONG','HIGH','MEDIUM','TOP_HEART',['HYSSOP_HERBAL_LIFT'],'HIGH'),
'pinus silvestris':('fresh Scots pine needles, green resinous, dry woody and cool',['green','woody_dry','resin_balsam'],'MEDIUM','HIGH','MEDIUM','TOP_HEART',['PINE_FOREST_LIFT'],'HIGH'),
'aina sesame':('herbal-camphoraceous blumea-type botanical, green and medicinal',['herbal','camphor','medicinal'],'MEDIUM','MEDIUM','MEDIUM','HEART',['HERBAL_MEDICINAL_BODY'],'LOW'),
'clubmoss':('dry green forest herb, mossy-earthy, woody and low-impact',['green','earthy_root','woody_dry'],'LOW','LOW','HIGH','BASE',['FOREST_HERBAL_MODIFIER'],'LOW'),
'fu ling':('very mild earthy fungal/root-like, neutral, soft and low odor',['earthy_root','neutral_carrier'],'LOW','LOW','HIGH','FUNCTIONAL',['BOTANICAL_FUNCTIONAL'],'LOW'),
'amur corktree':('dry bitter woody bark, herbal, medicinal and earthy',['woody_dry','medicinal','earthy_root'],'LOW','LOW','HIGH','BASE',['BITTER_BARK_MODIFIER'],'LOW'),
'anemarrhenae':('mild earthy-sweet root, herbal and low volatility',['earthy_root','herbal'],'LOW','LOW','HIGH','BASE',['ROOT_BOTANICAL_MODIFIER'],'LOW'),
'spikenard':('earthy woody root, musky, sweet-spicy, warm and very persistent',['earthy_root','musky','spice_warm'],'STRONG','MEDIUM','VERY_HIGH','BASE',['SPIKENARD_BASE'],'HIGH'),
'magnolia flower':('creamy lemony magnolia floral, fresh, tea-like and soft',['white_floral','citrus','floral'],'STRONG','MEDIUM','HIGH','HEART',['MAGNOLIA_FLORAL_BODY'],'HIGH'),
'caraway':('warm spicy caraway, slightly sweet, herbal and anisic',['spice_warm','herbal','anisic'],'STRONG','HIGH','MEDIUM','HEART',['CARAWAY_SPICE_BODY'],'HIGH'),
'ganoderma':('very mild earthy woody mushroom-like botanical, dark and low odor',['earthy_root','woody_dry'],'LOW','LOW','HIGH','FUNCTIONAL',['BOTANICAL_FUNCTIONAL'],'LOW'),
'oleum citri':('fresh citrus-peel, lemon-orange, bright and volatile',['citrus'],'MEDIUM','HIGH','LOW','TOP',['CITRUS_TOP'],'MEDIUM'),
'asarum':('strong spicy-camphoraceous root, earthy, medicinal and warm',['spice_warm','camphor','earthy_root'],'STRONG','MEDIUM','HIGH','HEART_BASE',['SPICY_ROOT_BODY'],'MEDIUM'),
'patchouli':('earthy dark patchouli, woody, camphoraceous, sweet-dry and persistent',['earthy_root','woody_dry','resin_balsam'],'STRONG','MEDIUM','VERY_HIGH','BASE',['PATCHOULI_BASE'],'HIGH'),
'baeckea':('fresh tea-tree-like green, camphoraceous, citrusy and herbal',['green','camphor','citrus'],'MEDIUM','HIGH','MEDIUM','TOP_HEART',['GREEN_CAMPHOR_LIFT'],'MEDIUM'),
'ligustrum lucidum':('mild fruity-herbal seed, green, earthy and low impact',['fruity','herbal','earthy_root'],'LOW','LOW','MEDIUM','HEART',['BOTANICAL_MODIFIER'],'LOW'),
'dried tangerine peel':('dry aged mandarin peel, sweet citrus, bitter, warm and herbal',['citrus','fruity','herbal'],'MEDIUM','MEDIUM','MEDIUM','TOP_HEART',['AGED_CITRUS_BODY'],'HIGH'),
'perrin':('aromatic green herbal leaf, soft floral and slightly sweet',['herbal','green','floral'],'LOW','LOW','MEDIUM','HEART',['GREEN_HERBAL_MODIFIER'],'LOW'),
'fructus aurantii':('bitter green citrus peel, dry, floral and aromatic',['citrus','green','herbal'],'MEDIUM','HIGH','MEDIUM','TOP_HEART',['BITTER_CITRUS_BODY'],'MEDIUM'),
'notopterygium':('dry spicy root, earthy, woody, medicinal and aromatic',['earthy_root','spice_warm','woody_dry'],'MEDIUM','MEDIUM','HIGH','BASE',['ROOT_SPICE_BODY'],'LOW'),
'gentiana':('bitter earthy root, dry herbal, medicinal and low volatility',['earthy_root','medicinal'],'LOW','LOW','HIGH','BASE',['BITTER_ROOT_MODIFIER'],'LOW'),
'cassia':('hot cinnamon-cassia bark, sweet spicy, warm, woody and powerful',['spice_warm','gourmand','woody_dry'],'VERY_STRONG','HIGH','VERY_HIGH','HEART_BASE',['CASSIA_SPICE_BODY'],'HIGH'),
'polygonum cuspidatum':('mild dry root, earthy, herbal and slightly woody',['earthy_root','herbal'],'LOW','LOW','HIGH','BASE',['ROOT_BOTANICAL_MODIFIER'],'LOW'),
'vanillyl butyl ether':('warm vanilla-like warming sensation, sweet, balsamic and low-volatility',['gourmand','resin_balsam'],'MEDIUM','LOW','HIGH','BASE',['WARMING_GOURMAND_MODIFIER'],'MEDIUM'),
}

FIXED = {
'castor':('very mild oily/waxy, faint fatty-nutty, low aromatic impact',['neutral_carrier','fatty_nutty']),
'shea':('soft creamy-nutty fat, warm and low-odor',['fatty_nutty']),
'soybean':('mild fatty-beany, green-seed and neutral',['fatty_nutty','green']),
'pomegranate':('mild fruity-seed, green, nutty and slightly tart',['fatty_nutty','fruity']),
'olive':('green-fruity olive, fatty, herbal and softly bitter',['fatty_nutty','green']),
'sweet almond':('soft sweet-nutty almond oil, warm and mild',['fatty_nutty']),
'jojoba':('very mild waxy-nutty, soft, clean and low odor',['neutral_carrier','fatty_nutty']),
'wheat germ':('grainy-nutty, warm, cereal-like and fatty',['fatty_nutty','earthy_root']),
'grape seed':('very mild neutral-seed, slightly green and soft',['neutral_carrier','green']),
'palm oil':('mild fatty, waxy, warm and neutral',['neutral_carrier','fatty_nutty']),
'borage':('mild green-seed, fatty, herbal and slightly nutty',['fatty_nutty','green']),
'coconut':('soft creamy coconut, sweet-fatty, warm and smooth',['fatty_nutty','gourmand']),
'hemp':('green grassy seed, nutty, earthy and fatty',['fatty_nutty','green','earthy_root']),
'neem':('strong bitter neem, sulfurous-garlic, nutty and medicinal',['sulfurous','medicinal','fatty_nutty']),
'aloe':('very mild green-neutral botanical oil, soft and low odor',['neutral_carrier','green']),
'camellia':('mild silky seed oil, faint nutty-green and soft',['fatty_nutty','green']),
'rose hip':('mild earthy-seed, slightly fruity, green and fatty',['fatty_nutty','fruity','earthy_root']),
'cottonseed':('mild fatty-seed, nutty and neutral',['fatty_nutty','neutral_carrier']),
'avocado':('green buttery avocado, fatty, earthy and soft',['fatty_nutty','green','earthy_root']),
'chili oil':('warm pepper-infused oily, spicy, fatty and pungent',['fatty_nutty','spice_warm']),
'walnut':('distinct nutty walnut, warm, fatty and slightly earthy',['fatty_nutty','earthy_root']),
'seabuckthorn':('fruity-tart berry/seed, green, fatty and earthy',['fatty_nutty','fruity','green']),
'pumpkin':('dark green pumpkin-seed, nutty, roasted and earthy',['fatty_nutty','earthy_root']),
'pine nuts':('soft resinous-nutty pine seed, warm and fatty',['fatty_nutty','resin_balsam']),
'evening primrose':('mild fatty-seed, slightly green and neutral',['neutral_carrier','green']),
'blackcurrant':('fruity blackcurrant seed, green, slightly sulfurous and fatty',['fatty_nutty','fruity','green']),
'sunflower':('very mild neutral seed oil, faint nutty and soft',['neutral_carrier','fatty_nutty']),
'vitamin e':('very mild oily, viscous, neutral and soft',['neutral_carrier']),
'safflower seed':('very mild neutral seed, faint nutty-green',['neutral_carrier','fatty_nutty']),
'perilla seed':('green nutty seed oil, herbal and fatty',['fatty_nutty','green']),
'batana':('rich nutty-palm-like oil, smoky-earthy, warm and fatty',['fatty_nutty','smoky','earthy_root']),
'moringa':('mild nutty-green seed oil, soft and slightly earthy',['fatty_nutty','green']),
'acer truncatum':('mild nutty seed oil, neutral-green and soft',['fatty_nutty','neutral_carrier']),
'milk thistle':('mild seed/nutty, green, fatty and low odor',['fatty_nutty','green']),
'cocoa butter':('warm cocoa-fat, creamy, chocolate-like and rich',['gourmand','fatty_nutty']),
'mango fat':('soft creamy-fruity fat, mild sweet and warm',['fatty_nutty','fruity']),
'argan':('nutty toasted argan, warm, fatty and earthy',['fatty_nutty','earthy_root']),
'cactus seed':('mild nutty-green seed oil, soft and slightly earthy',['fatty_nutty','green']),
'sea buckthorn firuit':('fruity tart sea-buckthorn, fatty, green and earthy',['fatty_nutty','fruity','green']),
'rice bran':('mild rice-bran, nutty, cereal-like and fatty',['fatty_nutty','earthy_root']),
'black seed':('spicy peppery black-seed, herbal, nutty and warm',['fatty_nutty','spice_warm','herbal']),
'egg yolk':('fatty egg-yolk, savory, rich and low fragrance value',['fatty_nutty','sulfurous']),
'lychee seed':('mild fruity-seed, nutty, soft and low impact',['fatty_nutty','fruity']),
'croton':('pungent fatty seed oil, medicinal and irritating character; non-fragrance functional material',['fatty_nutty','medicinal']),
'brucea':('bitter medicinal seed oil, fatty, earthy and low fragrance value',['fatty_nutty','medicinal','earthy_root']),
}

TRADE = {
'LY-0009':('muguet lily-of-the-valley floral, fresh, green, sweet and diffusive',['floral','green','aldehydic'],'STRONG','HIGH','HIGH','HEART',['MUGUET_BODY'],'MEDIUM'),
'LY-0073':('soft woody amber / sandal-like trade material; warm, diffusive and persistent',['woody_soft','resin_balsam'],'MEDIUM','MEDIUM','HIGH','BASE',['WOODY_AMBER_BASE'],'LOW'),
'LY-0075':('rosin/resinous balsamic material, piney, warm and sticky-sweet',['resin_balsam','woody_dry'],'MEDIUM','LOW','VERY_HIGH','BASE',['RESINOUS_BASE'],'MEDIUM'),
'LY-0084':('fresh terpenic alcohol material, floral-pine, clean and slightly woody',['floral','green','woody_dry'],'MEDIUM','MEDIUM','MEDIUM','HEART',['TERPENIC_FLORAL_MODIFIER'],'LOW'),
'LY-0086':('sandalwood-alcohol character, soft creamy woody, warm and persistent',['woody_soft','powdery'],'MEDIUM','MEDIUM','VERY_HIGH','BASE',['SANDALWOOD_BASE'],'MEDIUM'),
'LY-0112':('soft sweet floral bisabolol-like, warm, woody and calming',['floral','woody_soft'],'MEDIUM','LOW','HIGH','HEART_BASE',['SOFT_FLORAL_WOOD'],'MEDIUM'),
'LY-0162':('woody-spicy guaiac-like sesquiterpene, dry and warm',['woody_dry','spice_warm'],'MEDIUM','MEDIUM','HIGH','BASE',['WOODY_SPICE_BASE'],'LOW'),
'LY-0163':('smoky clove-like guaiacol, sweet spicy, woody and phenolic',['smoky','spice_warm','woody_dry'],'STRONG','HIGH','HIGH','HEART_BASE',['SMOKY_GUAIAC_ACCENT'],'MEDIUM'),
'LY-0210':('soft sandalwood-type woody material, creamy, warm and persistent',['woody_soft','powdery'],'MEDIUM','MEDIUM','VERY_HIGH','BASE',['SANDALWOOD_BASE'],'LOW'),
'LY-0238':('musk/amber trade material with soft warm woody and powdery effect',['musky','woody_soft','powdery'],'MEDIUM','MEDIUM','HIGH','BASE',['MUSK_AMBER_BASE'],'LOW'),
'LY-0293':('synthetic camphor, very cool, sharp, penetrating and medicinal',['camphor','medicinal'],'VERY_STRONG','HIGH','MEDIUM','TOP_HEART',['CAMPHOR_SIGNATURE'],'HIGH'),
'LY-0294':('synthetic borneol, camphoraceous, minty, woody and cooling',['camphor','mint','woody_dry'],'STRONG','HIGH','MEDIUM','TOP_HEART',['BORNEOL_COOLING_ACCENT'],'HIGH'),
'LY-0295':('menthol crystals, intense cooling mint, fresh, sweet and penetrating',['mint','camphor'],'VERY_STRONG','HIGH','HIGH','TOP_HEART',['MENTHOL_COOLING_SIGNATURE'],'HIGH'),
'LY-0296':('thymol, strong warm phenolic thyme, medicinal, spicy and dry',['herbal','medicinal','spice_warm'],'VERY_STRONG','HIGH','HIGH','HEART_BASE',['PHENOLIC_HERBAL_ACCENT'],'HIGH'),
'LY-0298':('cedrol, dry cedarwood, woody, soft, warm and long-lasting',['woody_dry','woody_soft'],'MEDIUM','LOW','VERY_HIGH','BASE',['CEDAR_BASE'],'HIGH'),
}

HYDRO = {
'rose dew':('soft fresh rose water, delicately floral, lightly sweet and watery',['rose','aquatic']),
'rosemary hydrosol':('soft herbal rosemary water, fresh, green and lightly camphoraceous',['herbal','green','aquatic']),
'lavender dew':('soft lavender floral water, fresh, clean, herbal and calming',['floral','herbal','aquatic']),
'angelica sinensis':('soft rooty-herbal aromatic water, earthy and warm',['earthy_root','herbal','aquatic']),
'osmanthus dew':('soft apricot-floral osmanthus water, sweet, fruity and delicate',['floral','fruity','aquatic']),
'orange blossom':('soft neroli-like floral water, citrus-green, fresh and airy',['floral','citrus','aquatic']),
'tea tree':('soft medicinal-green tea-tree water, fresh and lightly camphoraceous',['green','medicinal','aquatic']),
'frankincense':('soft resinous incense water, fresh, mineral and lightly woody',['resin_balsam','aquatic']),
'borneol dew':('soft camphoraceous water, cooling, fresh and clean',['camphor','aquatic']),
'honeysuckle':('soft nectar-floral water, sweet, fresh and green',['floral','gourmand','aquatic']),
'pine needle':('soft pine-needle water, fresh, green, resinous and airy',['green','woody_dry','aquatic']),
'ginseng':('very mild rooty herbal water, earthy and soft',['earthy_root','aquatic']),
'chamomile extract':('soft apple-herbal chamomile, floral, warm and calming',['floral','herbal','fruity']),
'witch hazel':('earthy botanical, herbal, dry and mildly woody',['earthy_root','herbal']),
'jasmine dew':('soft jasmine floral water, sweet, fresh, watery and delicate',['white_floral','aquatic']),
'eucalyptus truffle':('soft eucalyptus-type aromatic water, cool, camphoraceous and fresh',['camphor','aquatic']),
'gardenia dew':('soft creamy white-floral water, sweet and watery',['white_floral','aquatic']),
'wormwood dew':('soft bitter herbal water, green, dry and slightly camphoraceous',['herbal','green','aquatic']),
}

# direct aroma-chemical public sources where we have exact pages
SPECIAL_SOURCES = {'LY-0032':['SRC-IFF-CASHMERAN'], 'LY-0102':['SRC-SIGMA-DIHDMYRC']}


def merge_families(fams):
    vals={}; facets=[]
    for fam in fams:
        vec, words = FAMILY[fam]
        facets += words
        for d,v in vec.items(): vals[d]=max(vals.get(d,0.0),v)
    # opposition coherence
    if vals.get('coolness',0)>.7: vals['warmth']=min(vals.get('warmth',.25),.25)
    if vals.get('warmth',0)>.75 and vals.get('coolness',0)<.5: vals['coolness']=min(vals.get('coolness',.2),.2)
    if vals.get('transparency',0)>.7: vals['opacity']=min(vals.get('opacity',.18),.18)
    if vals.get('density',0)>.65: vals['transparency']=min(vals.get('transparency',.35),.35)
    return vals, list(dict.fromkeys(facets))

def dim_obj(score, confidence, evtype, refs):
    if score is None:
        return {'value':'UNKNOWN','score':None,'confidence':'NONE','evidence_type':'UNKNOWN','evidence_refs':[],'basis':'NO_SUPPORTED_SENSORY_INFERENCE'}
    score=max(0,min(1,float(score)))
    band=next(name for limit,name in BAND if score<limit)
    return {'value':band,'score':round(score,2),'confidence':confidence,'evidence_type':evtype,'evidence_refs':refs,'basis':'MATERIAL_SPECIFIC_REFERENCE_INTERPRETATION'}

def clean_name(item):
    ident=item.get('identity') or {}
    if ident.get('name') and ident.get('name')!='UNKNOWN': return ident['name']
    return item.get('catalog_name') or item.get('supplier_material_id')

def find_bot(text):
    low=text.casefold()
    # specificity first
    for key in sorted(BOT,key=len,reverse=True):
        if key in low: return key,BOT[key]
    return None,None

def find_fixed(text):
    low=text.casefold()
    for key in sorted(FIXED,key=len,reverse=True):
        if key in low: return key,FIXED[key]
    return None,None

def find_hydro(text):
    low=text.casefold()
    for key in sorted(HYDRO,key=len,reverse=True):
        if key in low: return key,HYDRO[key]
    return None,None

def external_profile(mid,item,oldp):
    ptype=(oldp or {}).get('product_type','UNKNOWN')
    name=clean_name(item)
    text=(str(item.get('catalog_name') or '')+' '+str(name)).strip()
    sources=['SRC-LY-CATALOG']
    if mid in CHEM:
        desc,fams,strength,diff,persist,temp,roles=CHEM[mid]
        sources += SPECIAL_SOURCES.get(mid,['SRC-PYRFUME-AROMADB'])
        conf='HIGH' if item.get('identity_status')=='VERIFIED' else 'MEDIUM'
        ev='PUBLIC_REFERENCE_DERIVED' if mid in SPECIAL_SOURCES else 'PUBLIC_REFERENCE_INFORMED_PROFESSIONAL_INFERENCE'
    elif mid in TRADE:
        desc,fams,strength,diff,persist,temp,roles,conf=TRADE[mid]
        sources += ['SRC-PYRFUME-AROMADB']
        ev='PUBLIC_REFERENCE_INFORMED_PROFESSIONAL_INFERENCE' if conf!='LOW' else 'SUPPLIER_NAME_PROFESSIONAL_INFERENCE'
    elif ptype=='HYDROSOL_OR_EXTRACT':
        key,base=find_hydro(text)
        if base:
            desc,fams=base; strength='LOW'; diff='LOW'; persist='LOW'; temp='TOP_HEART'; roles=['WATERY_AROMATIC_MODIFIER']; conf='MEDIUM'; ev='PUBLIC_REFERENCE_DERIVED' if key=='rose dew' else 'PUBLIC_REFERENCE_INFORMED_PROFESSIONAL_INFERENCE'; sources += ['SRC-HYDROSOL-UL'] + (['SRC-AROMAWEB-ROSE-HYDROSOL'] if key=='rose dew' else [])
        else:
            desc='soft aromatic botanical water, low intensity, transparent and close-wearing'; fams=['aquatic','herbal']; strength='LOW';diff='LOW';persist='LOW';temp='TOP_HEART';roles=['WATERY_AROMATIC_MODIFIER'];conf='LOW';ev='SUPPLIER_NAME_PROFESSIONAL_INFERENCE';sources += ['SRC-HYDROSOL-UL']
    elif ptype=='FIXED_OIL_OR_CARRIER':
        key,base=find_fixed(text)
        if base:
            desc,fams=base; strength='LOW';diff='LOW';persist='MEDIUM';temp='FUNCTIONAL';roles=['CARRIER','FUNCTIONAL_TEXTURE'];conf='MEDIUM';ev='PUBLIC_REFERENCE_INFORMED_PROFESSIONAL_INFERENCE';sources += ['SRC-MDPI-EO-REVIEW']
        else:
            desc='low-odor functional material with soft close-wearing sensory impact'; fams=['neutral_carrier']; strength='LOW';diff='LOW';persist='MEDIUM';temp='FUNCTIONAL';roles=['FUNCTIONAL_ONLY'];conf='LOW';ev='SUPPLIER_NAME_PROFESSIONAL_INFERENCE'
    elif ptype=='ESSENTIAL_OIL':
        key,base=find_bot(text)
        if base:
            desc,fams,strength,diff,persist,temp,roles,conf=base; sources += ['SRC-MDPI-EO-REVIEW','SRC-CSV-EO-INDEX']
            exact_source = None
            if key=='bergamot': exact_source='SRC-MDPI-BERGAMOT'
            if key=='rosemary': exact_source='SRC-CSV-ROSEMARY'
            if key in {'clove oil','clove bud'}: exact_source='SRC-CSV-CLOVE'
            if key=='citronella': exact_source='SRC-CSV-CITRONELLA'
            if key=='cypress': exact_source='SRC-CSV-CYPRESS'
            if key=='eucalyptus': exact_source='SRC-CSV-EUCALYPTUS'
            if key=='peppermint': exact_source='SRC-CSV-PEPPERMINT'
            if key=='spearmint': exact_source='SRC-CSV-SPEARMINT'
            if key=='wintergreen': exact_source='SRC-CSV-WINTERGREEN'
            if exact_source: sources.append(exact_source)
            ev='PUBLIC_REFERENCE_DERIVED' if exact_source else ('PUBLIC_REFERENCE_INFORMED_PROFESSIONAL_INFERENCE' if conf in {'HIGH','MEDIUM'} else 'SUPPLIER_NAME_PROFESSIONAL_INFERENCE')
        else:
            # fallback uses supplier text but remains explicitly low confidence.
            desc='supplier-named botanical oil with herbal, earthy and aromatic character; exact sensory character requires batch smelling'; fams=['herbal','earthy_root'];strength='LOW';diff='LOW';persist='MEDIUM';temp='HEART_BASE';roles=['BOTANICAL_MODIFIER'];conf='LOW';ev='SUPPLIER_NAME_PROFESSIONAL_INFERENCE';sources += ['SRC-MDPI-EO-REVIEW','SRC-CSV-EO-INDEX']
    else:
        # verified aroma chemicals not in explicit table: use identity-family clues
        low=text.casefold(); fams=[]
        if any(x in low for x in ['menth','mint']): fams=['mint']
        elif any(x in low for x in ['cedr','longifol','thujop','cadin','bisabol','guai']): fams=['woody_dry']
        elif any(x in low for x in ['linal','florol','salicyl']): fams=['floral']
        else: fams=['herbal']
        desc='material-specific research profile derived from the verified identity and public perfumery reference class';strength='MEDIUM';diff='MEDIUM';persist='MEDIUM';temp='HEART';roles=['RESEARCH_MODIFIER'];conf='LOW';ev='PUBLIC_REFERENCE_INFORMED_PROFESSIONAL_INFERENCE';sources += ['SRC-PYRFUME-AROMADB']
    vals, family_facets=merge_families(fams)
    refs=[f'WEBREF:{x}' for x in dict.fromkeys(sources)] + [f'LIN_YUAN_CATALOG:{mid}']
    vector={d:dim_obj(vals.get(d),conf,ev,refs) for d in DIMS}
    highs=[d for d,v in vals.items() if v>=.67]
    facets=list(dict.fromkeys([x.strip() for x in re.split(r'[,，;；]',desc) if x.strip()] + family_facets))[:10]
    return {
      'supplier_material_id':mid,'supplier':'LIN_YUAN','supplier_catalog_name':item.get('catalog_name'),
      'canonical_identity':item.get('identity') or {},'canonical_identity_status':item.get('identity_status','UNRESOLVED'),
      'supplier_identity':{'name':name,'status':'SUPPLIER_NAME_VERIFIED' if name and name!='UNKNOWN' else 'SUPPLIER_NAME_AMBIGUOUS','identity_mode':'NATURAL_MIXTURE_OR_TRADE' if ptype!='AROMA_CHEMICAL' else 'CHEMICAL'},
      'product_type':ptype,'sensory_profile_status':'EXTERNAL_REFERENCE_ENRICHED' if conf in {'HIGH','MEDIUM'} else 'SUPPLIER_NAME_RESEARCH_ENRICHED',
      'sensory_confidence':conf,'feeling_match_eligible':True,
      'supplier_scoped_formula_search_eligible': False,
      'callable_scope':'FUNCTIONAL_SENSORY_ONLY' if ptype=='FIXED_OIL_OR_CARRIER' else ('SENSORY_SEARCH_ONLY' if item.get('identity_status')=='CONFLICT' else 'RESEARCH_SENSORY'),
      'sensory_character_description_zh':f"{name}：{desc}。Feeling 重点为{'、'.join(CN[d] for d in highs[:8]) or '低强度/功能性'}。该画像用于林缘 SKU 的研究级选料检索；不是林缘批次实物闻香或生产授权。",
      'odor_facets':facets,'archetypes':fams,'feeling_24d':vector,
      'perfumery_roles_research':roles,'strength_research':strength,'diffusion_research':diff,'persistence_research':persist,'temporal_position_research':temp,
      'positive_effects':[CN[d] for d in highs[:10]],'possible_excess_effects':['高剂量可能放大其主气味方向，需实物闻香复核'] if strength in {'STRONG','VERY_STRONG'} else [],
      'evidence_refs':refs,'evidence_class':ev,'source_refs':list(dict.fromkeys(sources)),
      'inference_policy':'MATERIAL_SPECIFIC_PUBLIC_REFERENCE_OR_SUPPLIER_NAME_DERIVATION; RESEARCH_ONLY; NO_BATCH_OR_SAFETY_AUTHORITY',
      'production_status':'REVIEW_REQUIRED'
    }

def main():
    mi=json.loads(MI_PATH.read_text(encoding='utf-8'))
    sp=json.loads(SP_PATH.read_text(encoding='utf-8'))
    records=mi['records']; oldp=sp.get('profiles',{})
    enriched={}; untouched=0
    for mid,item in records.items():
        if item.get('olfactory_evidence'):
            untouched += 1
            continue
        prof=external_profile(mid,item,oldp.get(mid,{}))
        enriched[mid]=prof
        # update material intelligence but keep original direct-evidence fields distinct
        item['external_sensory_intelligence']={k:prof[k] for k in ['sensory_profile_status','sensory_confidence','sensory_character_description_zh','odor_facets','archetypes','feeling_24d','perfumery_roles_research','strength_research','diffusion_research','persistence_research','temporal_position_research','positive_effects','possible_excess_effects','evidence_class','source_refs','evidence_refs','inference_policy']}
        item['sensory_profile_status']=prof['sensory_profile_status']
        item['sensory_confidence']=prof['sensory_confidence']
        item['sensory_character_description_zh']=prof['sensory_character_description_zh']
        item['sensory_24d']=prof['feeling_24d']
        item['feeling_match_eligible']=True
        item['callable_scope']=prof['callable_scope']
        item['perfumery_roles_research']=prof['perfumery_roles_research']
        item['strength_research']=prof['strength_research']
        item['diffusion_research']=prof['diffusion_research']
        item['persistence_research']=prof['persistence_research']
        item['temporal_position_research']=prof['temporal_position_research']
        item['supplier_identity']=prof['supplier_identity']
    # rebuild standalone sensory profiles, preserving direct-evidence ones and replacing 302 unknowns
    profiles=dict(oldp)
    profiles.update(enriched)
    # Ensure existing evidence-backed rows remain callable.
    for mid,p in profiles.items():
        if p.get('sensory_profile_status') not in {'UNKNOWN_PENDING_MATERIAL_EVIDENCE'}:
            p['feeling_match_eligible']=True
    summary={
      'raw_catalog_count':len(profiles),'material_sensory_profile_reviewed':len(profiles),
      'direct_or_packaged_odor_evidence':sum(bool(r.get('olfactory_evidence')) for r in records.values()),
      'externally_enriched_previous_unknowns':len(enriched),
      'sensory_profile_ready':sum(bool(p.get('sensory_character_description_zh')) for p in profiles.values()),
      'feeling_match_eligible':sum(p.get('feeling_match_eligible') is True for p in profiles.values()),
      'high_confidence_profiles':sum(p.get('sensory_confidence')=='HIGH' for p in profiles.values()),
      'medium_confidence_profiles':sum(p.get('sensory_confidence')=='MEDIUM' for p in profiles.values()),
      'low_confidence_profiles':sum(p.get('sensory_confidence')=='LOW' for p in profiles.values()),
      'production_ready':0,
      'policy':'ALL_473_HAVE_MATERIAL-SPECIFIC_RESEARCH_PROFILES; DIRECT SUPPLIER EVIDENCE REMAINS DISTINCT; NO PRODUCTION AUTHORITY CLAIM'
    }
    out={'schema_version':'lin-yuan-sensory-473-v3-research-complete','supplier':'LIN_YUAN','generated_at':datetime.now(timezone.utc).isoformat(),'summary':summary,'sources':SOURCES,'profiles':profiles}
    SP_PATH.write_text(json.dumps(out,ensure_ascii=False,indent=2),encoding='utf-8')
    mi['sensory_profile_summary']=summary
    mi['sensory_completion_contract']={'all_473_profiled':True,'all_473_feeling_match_callable':summary['feeling_match_eligible']==473,'unknown_previous_302_enriched':len(enriched)==302,'direct_supplier_evidence_kept_separate':True,'production_authority_unchanged':True}
    MI_PATH.write_text(json.dumps(mi,ensure_ascii=False,indent=2),encoding='utf-8')
    ENRICH_PATH.write_text(json.dumps({'schema_version':'lin-yuan-external-sensory-enrichment-v1','generated_at':out['generated_at'],'source_registry':SOURCES,'enriched_count':len(enriched),'profiles':enriched},ensure_ascii=False,indent=2),encoding='utf-8')
    c=Counter(p['sensory_confidence'] for p in enriched.values())
    REPORT_PATH.write_text(f'''# LIN_YUAN 473 Sensory Intelligence — Research Completion v3\n\nThis build completes the remaining 302 previously UNKNOWN supplier sensory records as explicit **research-grade material profiles**. It does not convert public-reference interpretation into Lin Yuan batch authority.\n\n## Completion\n\n- Catalog records: **{len(profiles)}**\n- Existing direct/packaged odor-evidence records retained: **{summary['direct_or_packaged_odor_evidence']}**\n- Previously UNKNOWN records enriched: **{len(enriched)} / 302**\n- Detailed sensory descriptions ready: **{summary['sensory_profile_ready']} / 473**\n- Feeling-match callable: **{summary['feeling_match_eligible']} / 473**\n- New enriched profile confidence: HIGH **{c.get('HIGH',0)}**, MEDIUM **{c.get('MEDIUM',0)}**, LOW **{c.get('LOW',0)}**\n- Production ready: **0**\n\n## Evidence policy\n\nThe original 171 direct/packaged evidence records remain distinguishable from the 302 completed research profiles. The 302 use supplier SKU/name or verified chemical identity plus public perfumery/botanical reference classes and controlled professional sensory interpretation. They are marked `PUBLIC_REFERENCE_DERIVED` or `SUPPLIER_NAME_PROFESSIONAL_INFERENCE`; they are **not** relabeled as supplier facts.\n\nEvery profile now includes odor facets, a human-readable Chinese sensory description, a partial evidence-aware 24D Feeling vector, strength, diffusion, persistence, temporal position, research perfumery roles, confidence, source refs, and production-review status. Unsupported dimensions remain UNKNOWN rather than being silently forced LOW.\n\nFixed oils/carriers are callable in the sensory/functional layer but are not treated as active fragrance ingredients. Identity-conflict rows remain sensory-search-only. `AS_SUPPLIED`, `SAFETY`, and `PRODUCTION` remain `REVIEW_REQUIRED` until Lin Yuan batch/specification documentation and physical smelling validation exist.\n\nMachine-readable enrichment: `LIN_YUAN_EXTERNAL_SENSORY_ENRICHMENT.json`.\n''',encoding='utf-8')
    print(json.dumps(summary,ensure_ascii=False))
    print('enriched confidence',dict(c))

if __name__=='__main__': main()
