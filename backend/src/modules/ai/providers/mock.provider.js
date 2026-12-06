/**
 * Deterministic mock LLM adapter for automated backend, frontend, and Playwright E2E tests.
 * Proposes genuine backend tool calls so the full tool registry, Travel Knowledge Platform,
 * RAG pipeline, RBAC, and confirmation workflow are exercised end-to-end without fabricated data.
 */

const STOP_WORDS = new Set([
  'about', 'activities', 'activity', 'acclimatization', 'advice', 'after', 'again', 'all', 'also',
  'and', 'any', 'are', 'attractions', 'attraction', 'based', 'before', 'below', 'best', 'between',
  'budget', 'budgets', 'can', 'compare', 'cost', 'costs', 'could', 'cultural', 'daily', 'day',
  'days', 'destination', 'destinations', 'details', 'discover', 'does', 'estimate', 'estimated',
  'estimates', 'etiquette', 'existing', 'expense', 'expenses', 'explore', 'find', 'for', 'forecast',
  'from', 'give', 'good', 'guide', 'guides', 'have', 'here', 'highlights', 'how', 'india', 'indian',
  'info', 'information', 'inr', 'itinerary', 'itineraries', 'know', 'landmarks', 'less', 'list',
  'local', 'luxury', 'make', 'many', 'max', 'me', 'moderate', 'monuments', 'more', 'most', 'much',
  'my', 'nature', 'near', 'next', 'notes', 'optimize', 'order', 'other', 'our', 'outdoor', 'overview',
  'per', 'place', 'places', 'plan', 'planning', 'please', 'prepare', 'preparation', 'published',
  'range', 'recommend', 'recommendation', 'recommendations', 'related', 'route', 'safe', 'safety',
  'sample', 'search', 'see', 'show', 'sights', 'similar', 'some', 'spend', 'spending', 'stay',
  'style', 'suggest', 'suggested', 'suitable', 'summary', 'tell', 'than', 'that', 'the', 'their',
  'them', 'there', 'these', 'things', 'this', 'tips', 'to', 'top', 'transport', 'transportation',
  'travel', 'traveler', 'traveling', 'trip', 'trips', 'typical', 'under', 'usd', 'verified', 'visit',
  'visiting', 'walking', 'want', 'weather', 'what', 'when', 'where', 'which', 'who', 'why', 'will',
  'with', 'within', 'would', 'you', 'your',
]);

const CATEGORY_PATTERNS = [
  ['HERITAGE', /\bheritage|forts?|palaces?|temples?|monuments?|historic/i],
  ['ALPINE', /\balpine|himalayan?|mountain|mountains|hill station/i],
  ['ADVENTURE', /\badventure|trekking|rafting|paragliding/i],
  ['NATURE', /\bnature|tea\s*valley|valleys?|shola|forest|waterfall/i],
  ['CULTURE', /\bcultur(?:e|al)|craft|bazaar|monaster(?:y|ies)/i],
  ['WILDLIFE', /\bwildlife|safari|national\s*park|bird/i],
  ['WELLNESS', /\bwellness|yoga|ashram|relax/i],
  ['COASTAL', /\bcoastal|beach|backwater|island/i],
  ['CULINARY', /\bculinary|food|cuisine/i],
];

const ACTIVITY_TAG_PATTERNS = [
  ['trekking', /\btrek(?:king)?\b/i],
  ['hiking', /\bhik(?:e|ing)\b/i],
  ['camping', /\bcamp(?:ing)?\b/i],
  ['sightseeing', /\bsightseeing\b/i],
  ['cultural-experiences', /\bcultural\s+experiences?\b/i],
  ['heritage-exploration', /\bheritage\b/i],
  ['wildlife-experiences', /\bwildlife\b/i],
  ['water-activities', /\bwater|rafting|backwater|kayak/i],
  ['food-experiences', /\bfood|culinary\b/i],
  ['adventure-activities', /\badventure\b/i],
  ['relaxation', /\brelax(?:ation)?|yoga\b/i],
];

export async function callMockProvider({ messages, contextMetadata = {}, onChunk = null }) {
  const turnToolMessages = getCurrentTurnToolMessages(messages);
  const lastUserMsg = [...messages].reverse().find((m) => m.role === 'user');
  const rawUserText = stripUntrustedWrapper(lastUserMsg?.content || '');
  const lower = rawUserText.toLowerCase();
  const activeTripId = contextMetadata?.activeTripId || extractObjectId(rawUserText);

  // Turn 1: initial read/proposal planning
  if (turnToolMessages.length === 0) {
    const toolCalls = planInitialToolCalls({ userText: rawUserText, lower, activeTripId });
    return {
      content: '',
      toolCalls,
      usage: { promptTokens: 120, completionTokens: 40, totalTokens: 160 },
    };
  }

  const parsedResults = turnToolMessages.map((m) => ({
    name: m.name,
    data: safeParseJson(m.content),
  }));

  // Follow-up 1: itinerary optimization preview -> confirmation proposal
  const optRes = parsedResults.find((r) => r.name === 'optimizeItinerary' && r.data?.dayId);
  if (optRes && !parsedResults.some((r) => r.name === 'applyItineraryOptimization')) {
    return {
      content: '',
      toolCalls: [
        {
          id: 'mock_tc_apply',
          name: 'applyItineraryOptimization',
          arguments: {
            tripId: optRes.data.tripId,
            dayId: optRes.data.dayId,
            orderedActivityIds: (optRes.data.proposedActivities || []).map((a) => a.id),
          },
        },
      ],
      usage: { promptTokens: 140, completionTokens: 30, totalTokens: 170 },
    };
  }

  // Follow-up 2: once searchDestinations identifies published destinations, inspect detail tools
  const detailFollowUps = planDestinationFollowUpCalls({
    userText: rawUserText,
    lower,
    parsedResults,
  });
  if (detailFollowUps.length > 0) {
    return {
      content: '',
      toolCalls: detailFollowUps,
      usage: { promptTokens: 150, completionTokens: 45, totalTokens: 195 },
    };
  }

  // Final synthesis grounded strictly in actual tool outputs
  const finalText = synthesizeGroundedResponse({ userText: rawUserText, lower, parsedResults });
  if (typeof onChunk === 'function') {
    for (const part of finalText.match(/.{1,40}/g) || [finalText]) {
      onChunk(part);
    }
  }

  return {
    content: finalText,
    toolCalls: [],
    usage: { promptTokens: 180, completionTokens: 90, totalTokens: 270 },
  };
}

function getCurrentTurnToolMessages(messages) {
  const toolMsgs = [];
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if (messages[i].role === 'user') break;
    if (messages[i].role === 'tool') toolMsgs.unshift(messages[i]);
  }
  return toolMsgs;
}

function planInitialToolCalls({ userText, lower, activeTripId }) {
  const toolCalls = [];

  if (/optimize.*itinerary|itinerary.*optim/i.test(lower) && activeTripId) {
    toolCalls.push({
      id: 'mock_tc_1',
      name: 'optimizeItinerary',
      arguments: { tripId: activeTripId },
    });
    return toolCalls;
  }

  if (/\b(my trip budget|trip budget|my spending|expense|balance|settle)\b/i.test(lower) && activeTripId) {
    toolCalls.push({
      id: 'mock_tc_1',
      name: 'analyzeTripSpending',
      arguments: { tripId: activeTripId },
    });
    return toolCalls;
  }

  if (/\bbudget|spend/i.test(lower) && activeTripId && !/\bdestination|day\b/i.test(lower)) {
    toolCalls.push({
      id: 'mock_tc_1',
      name: 'analyzeTripSpending',
      arguments: { tripId: activeTripId },
    });
    return toolCalls;
  }

  if (/feasib|route|distance/i.test(lower) && activeTripId) {
    toolCalls.push({
      id: 'mock_tc_1',
      name: 'getRouteFeasibility',
      arguments: { tripId: activeTripId },
    });
    return toolCalls;
  }

  if (/existing trip|my trip|trip details|about.*trip/i.test(lower)) {
    if (activeTripId) {
      toolCalls.push({
        id: 'mock_tc_1',
        name: 'getTripDetails',
        arguments: { tripId: activeTripId },
      });
    } else {
      toolCalls.push({
        id: 'mock_tc_1',
        name: 'getUserTrips',
        arguments: { limit: 5 },
      });
    }
    return toolCalls;
  }

  if (/create.*trip|save.*plan/i.test(lower) && !/recommend|suggest|sample/i.test(lower)) {
    toolCalls.push({
      id: 'mock_tc_1',
      name: 'createTrip',
      arguments: {
        title: 'AI Proposed Mountain Escape',
        startDate: '2027-08-10',
        endDate: '2027-08-14',
        travelersCount: 4,
        budgetTotal: 30000,
        budgetCurrency: 'INR',
      },
    });
    return toolCalls;
  }

  const placeQueries = extractDestinationQueries(userText);
  const categoryFilter = extractCategoryFilter(userText);
  const activityTagFilter = extractActivityTagFilter(userText);
  const budgetConstraint = extractBudgetConstraint(userText);

  const isExplicitRecQuery =
    /\brecommend|suggest|discover|destinations?\b/i.test(lower) &&
    (placeQueries.length === 0 ||
      Boolean(categoryFilter || activityTagFilter || budgetConstraint.maxBudgetPerDay || budgetConstraint.budgetLevel));

  if (isExplicitRecQuery && !/\bcompare\b/i.test(lower)) {
    const recArgs = { limit: 5 };
    if (categoryFilter) recArgs.category = categoryFilter;
    if (activityTagFilter) recArgs.activityTag = activityTagFilter;
    if (budgetConstraint.budgetLevel) recArgs.budgetLevel = budgetConstraint.budgetLevel;
    if (budgetConstraint.maxBudgetPerDay) {
      recArgs.maxBudgetPerDay = budgetConstraint.maxBudgetPerDay;
      if (budgetConstraint.currency) recArgs.currency = budgetConstraint.currency;
    }

    toolCalls.push({
      id: 'mock_tc_1',
      name: 'recommendDestinations',
      arguments: recArgs,
    });
    if (/activit/i.test(lower)) {
      toolCalls.push({
        id: 'mock_tc_2',
        name: 'listDestinationActivities',
        arguments: { limit: 8 },
      });
    } else {
      toolCalls.push({
        id: 'mock_tc_2',
        name: 'searchTravelInformation',
        arguments: { query: userText.slice(0, 120), limit: 4 },
      });
    }
    return toolCalls;
  }

  if (placeQueries.length > 0) {
    placeQueries.slice(0, 2).forEach((q, idx) => {
      toolCalls.push({
        id: `mock_tc_dest_${idx + 1}`,
        name: 'searchDestinations',
        arguments: { q, limit: 3 },
      });
    });
    toolCalls.push({
      id: 'mock_tc_rag',
      name: 'searchTravelInformation',
      arguments: { query: userText.slice(0, 120), limit: 4 },
    });
    return toolCalls;
  }

  if (/\bactivit/i.test(lower)) {
    toolCalls.push({
      id: 'mock_tc_1',
      name: 'listDestinationActivities',
      arguments: { limit: 10 },
    });
    toolCalls.push({
      id: 'mock_tc_2',
      name: 'recommendDestinations',
      arguments: {
        limit: 5,
        ...(activityTagFilter ? { activityTag: activityTagFilter } : {}),
        ...(categoryFilter ? { category: categoryFilter } : {}),
      },
    });
    return toolCalls;
  }

  if (/\battraction|landmark|monument|sights|things to see/i.test(lower)) {
    toolCalls.push({
      id: 'mock_tc_1',
      name: 'listDestinationAttractions',
      arguments: { limit: 6 },
    });
    toolCalls.push({
      id: 'mock_tc_2',
      name: 'searchTravelInformation',
      arguments: { query: userText.slice(0, 120), limit: 4 },
    });
    return toolCalls;
  }

  toolCalls.push({
    id: 'mock_tc_1',
    name: 'searchTravelInformation',
    arguments: { query: userText.slice(0, 120), limit: 4 },
  });
  return toolCalls;
}

function planDestinationFollowUpCalls({ userText, lower, parsedResults }) {
  const alreadyFollowedUp = parsedResults.some((r) =>
    [
      'getDestinationDetails',
      'listDestinationAttractions',
      'listDestinationActivities',
      'listDestinationGuides',
      'listDestinationBudgets',
      'listDestinationSampleItineraries',
      'getWeatherForecast',
    ].includes(r.name)
  );
  if (alreadyFollowedUp) return [];

  const matchedDests = [];
  const seenSlugs = new Set();
  for (const r of parsedResults) {
    if (r.name === 'searchDestinations' && Array.isArray(r.data?.items)) {
      const top = r.data.items[0];
      if (top?.slug && !seenSlugs.has(top.slug)) {
        seenSlugs.add(top.slug);
        matchedDests.push(top);
      }
    }
  }
  if (matchedDests.length === 0) return [];

  const wantsCompare = /\bcompare\b/i.test(lower) && matchedDests.length >= 2;
  const wantsAttractions = /\battraction|landmark|monument|visit|see|fort|temple|park/i.test(lower);
  const wantsActivities = /\bactivit|things to do|trek|hik|raft/i.test(lower);
  const wantsGuides = /\bguide|safety|safe|acclimat|transport|prepare|preparation|etiquette|season|before you travel/i.test(lower);
  const wantsBudget = /\bbudget|cost|daily|estimate|price|spend/i.test(lower);
  const wantsItinerary = /\bitinerary|sample|days?|plan|circuit/i.test(lower);
  const wantsWeather = /\bweather|forecast/i.test(lower);
  const isGeneralOverview =
    !wantsAttractions &&
    !wantsActivities &&
    !wantsGuides &&
    !wantsBudget &&
    !wantsItinerary &&
    !wantsWeather &&
    !wantsCompare;

  const budgetConstraint = extractBudgetConstraint(userText);
  const calls = [];
  const targets = wantsCompare ? matchedDests.slice(0, 2) : matchedDests.slice(0, 1);

  for (const dest of targets) {
    if (wantsWeather && dest.latitude != null && dest.longitude != null) {
      calls.push({
        id: `mock_fu_weather_${dest.slug}`,
        name: 'getWeatherForecast',
        arguments: {
          latitude: dest.latitude,
          longitude: dest.longitude,
          locationName: dest.name,
          days: 5,
        },
      });
    }
    if (wantsAttractions || wantsCompare || isGeneralOverview) {
      calls.push({
        id: `mock_fu_attr_${dest.slug}`,
        name: 'listDestinationAttractions',
        arguments: { slug: dest.slug, limit: 6 },
      });
    }
    if (wantsActivities || isGeneralOverview) {
      calls.push({
        id: `mock_fu_act_${dest.slug}`,
        name: 'listDestinationActivities',
        arguments: { slug: dest.slug, limit: 8 },
      });
    }
    if (wantsGuides || isGeneralOverview) {
      calls.push({
        id: `mock_fu_guide_${dest.slug}`,
        name: 'listDestinationGuides',
        arguments: { slug: dest.slug, limit: 4 },
      });
    }
    if (wantsBudget || wantsCompare || isGeneralOverview) {
      calls.push({
        id: `mock_fu_budget_${dest.slug}`,
        name: 'listDestinationBudgets',
        arguments: {
          slug: dest.slug,
          ...(budgetConstraint.budgetLevel ? { budgetLevel: budgetConstraint.budgetLevel } : {}),
          ...(budgetConstraint.currency ? { currency: budgetConstraint.currency } : {}),
        },
      });
    }
    if (wantsItinerary || wantsCompare || isGeneralOverview) {
      calls.push({
        id: `mock_fu_itin_${dest.slug}`,
        name: 'listDestinationSampleItineraries',
        arguments: { slug: dest.slug, limit: 3 },
      });
    }
  }

  return calls.slice(0, 6);
}

function synthesizeGroundedResponse({ userText, parsedResults }) {
  const lines = [];
  const searchDestResults = parsedResults.filter((r) => r.name === 'searchDestinations');
  const foundAnyDest = searchDestResults.some((r) => (r.data?.items || []).length > 0);
  const hasDetailResults = parsedResults.some((r) =>
    [
      'listDestinationAttractions',
      'listDestinationActivities',
      'listDestinationGuides',
      'listDestinationBudgets',
      'listDestinationSampleItineraries',
      'getDestinationDetails',
    ].includes(r.name)
  );

  for (const r of parsedResults) {
    if (r.data?.error) {
      lines.push(`Notice (${r.name}): ${r.data.error}`);
      continue;
    }

    if (r.name === 'recommendDestinations') {
      const items = r.data?.items || [];
      if (items.length === 0) {
        lines.push('No published Wanderwise destinations matched your current filters.');
      } else {
        lines.push(
          `Based on Wanderwise published destinations (${r.data.providerSource || 'engine'}): ${items
            .map((i) => `${i.destination?.name} (${i.reasons?.[0] || 'Matched preferences'})`)
            .join('; ')}.`
        );
      }
    } else if (r.name === 'searchDestinations') {
      const items = r.data?.items || [];
      if (items.length > 0) {
        const dest = items[0];
        lines.push(
          `Destination: ${dest.name}${dest.stateProvince ? `, ${dest.stateProvince}` : ''}${dest.country ? `, ${dest.country}` : ''} — ${dest.shortDescription}${dest.budgetLevel ? ` (Budget tier: ${dest.budgetLevel})` : ''}.`
        );
      }
    } else if (r.name === 'listDestinationAttractions' || r.name === 'getDestinationAttractions') {
      const items = r.data?.items || [];
      const dName = r.data?.destination?.name;
      if (items.length === 0) {
        lines.push(
          dName
            ? `No published attractions are currently recorded in Wanderwise for ${dName}.`
            : 'No published attractions matched that query.'
        );
      } else {
        lines.push(
          `Published Attractions${dName ? ` in ${dName}` : ''}: ${items
            .map((a) => `${a.name} [${a.category}, verification: ${a.sourceMetadata?.verificationStatus || 'UNVERIFIED'}]`)
            .join('; ')}.`
        );
      }
    } else if (r.name === 'listDestinationActivities') {
      const items = r.data?.items || [];
      const dName = r.data?.destination?.name;
      if (items.length > 0) {
        lines.push(
          `Curated Activities${dName ? ` for ${dName}` : ''}: ${items
            .map((a) => `${a.name} (${a.category})`)
            .join(', ')}.`
        );
      } else if (dName) {
        lines.push(`No curated activity tags are currently linked to ${dName}.`);
      }
    } else if (r.name === 'listDestinationGuides') {
      const items = r.data?.items || [];
      const dName = r.data?.destination?.name;
      if (items.length === 0) {
        lines.push(
          dName ? `No published travel guides are currently available for ${dName}.` : 'No travel guides found.'
        );
      } else {
        for (const g of items) {
          const highlights = [g.localTravelInformation, g.safetyInformation].filter(Boolean).join(' ');
          lines.push(
            `Travel Guide — ${g.title} [${g.category}, ${g.sourceMetadata?.verificationStatus || 'UNVERIFIED'}]: ${g.content}${highlights ? ` Key notes: ${highlights}` : ''}`
          );
        }
      }
    } else if (r.name === 'listDestinationBudgets') {
      const items = r.data?.items || [];
      const dName = r.data?.destination?.name || 'Destination';
      const ind = r.data?.destination?.indicativeBudget;
      if (items.length > 0) {
        for (const b of items) {
          const conv = b.normalizedEstimate
            ? b.normalizedEstimate.dailyTotalEstimate != null
              ? ` (~${b.normalizedEstimate.currency} ${b.normalizedEstimate.dailyTotalEstimate}/day approximate reference conversion)`
              : ` (${b.normalizedEstimate.note})`
            : '';
          lines.push(
            `Indicative Budget Estimate (isEstimate=true, not a live quote) for ${dName} [${b.budgetLevel} · ${b.travelerType}]: ${b.currency} ${b.dailyTotalEstimate}/day (Accommodation ${b.accommodationEstimate}, Food ${b.foodEstimate}, Local Transport ${b.localTransportEstimate}, Activities ${b.activitiesEstimate})${conv}.`
          );
        }
      } else if (ind?.maxPerDay != null) {
        lines.push(
          `Indicative Planning Estimate (isEstimate=true, not a live quote) for ${dName}: ${ind.currency || 'USD'} ${ind.minPerDay ?? 0}-${ind.maxPerDay} per day.`
        );
      } else {
        lines.push(`No verified daily budget estimate is currently published for ${dName}.`);
      }
    } else if (r.name === 'listDestinationSampleItineraries') {
      const items = r.data?.items || [];
      const dName = r.data?.destination?.name || 'Destination';
      if (items.length === 0) {
        lines.push(`No published sample itineraries are currently available for ${dName}.`);
      } else {
        for (const it of items) {
          const dayLabels = (it.days || []).map((d) => `Day ${d.dayNumber}: ${d.title}`).join('; ');
          lines.push(
            `Sample Itinerary — ${it.title} (${it.durationDays} days / ${it.durationNights} nights, ${it.budgetLevel}): ${it.description}${dayLabels ? ` Plan: ${dayLabels}.` : ''}`
          );
        }
      }
    } else if (r.name === 'getTripDetails') {
      const t = r.data?.trip || r.data;
      lines.push(
        `Retrieved your trip "${t?.title || 'Trip'}" (${t?.status || 'PLANNING'}, ${t?.travelersCount || 1} travelers, budget ${t?.budget?.currency || 'USD'} ${t?.budget?.total ?? 0}).`
      );
    } else if (r.name === 'getUserTrips') {
      const items = r.data?.items || [];
      lines.push(
        items.length > 0
          ? `Found ${items.length} trip(s): ${items.map((t) => t.title).join(', ')}.`
          : 'You have no trips yet.'
      );
    } else if (r.name === 'analyzeTripSpending') {
      lines.push(
        `Financial summary: Budget ${r.data?.budget?.currency || 'USD'} ${r.data?.budget?.totalBudget ?? 0}, Actual spent ${r.data?.budget?.actualSpent ?? 0}.`
      );
    } else if (r.name === 'getRouteFeasibility') {
      lines.push(
        `Feasibility check: ${r.data?.isFeasible ? 'Feasible' : 'Issues detected'} (${r.data?.observations?.length || 0} observations).`
      );
    } else if (r.name === 'applyItineraryOptimization' || r.name === 'createTrip') {
      lines.push(
        `I prepared a confirmation proposal for ${r.name}. Review and confirm the action card below to apply changes.`
      );
    } else if (r.name === 'getWeatherForecast') {
      if (r.data?.available) {
        lines.push(
          `Weather forecast for ${r.data.locationName || 'coordinates'} (${r.data.provider}, ${r.data.freshness}): Current ${r.data.current?.temperatureC ?? 'N/A'}°C.`
        );
      } else {
        lines.push(r.data?.error || 'Weather forecast unavailable.');
      }
    } else if (r.name === 'searchTravelInformation') {
      const chunks = r.data?.chunks || [];
      const queriedPlaces = extractDestinationQueries(userText).map((p) => p.toLowerCase());
      const matchesQueriedPlace =
        queriedPlaces.length === 0 ||
        chunks.some((c) => {
          const hay = `${c.title || ''} ${c.source || ''} ${c.content || ''}`.toLowerCase();
          return queriedPlaces.some((p) => hay.includes(p));
        });

      if (searchDestResults.length > 0 && !foundAnyDest && !matchesQueriedPlace) {
        const queriedLabel = extractDestinationQueries(userText).join(', ') || userText.slice(0, 60);
        lines.push(
          `No verified published Wanderwise records were found matching "${queriedLabel}". Available travel knowledge only covers published destinations and curated guides on the Discover page.`
        );
      } else if (chunks.length > 0 && !hasDetailResults) {
        lines.push(
          `Retrieved knowledge (${r.data?.retrievalStrategy}): ${chunks.map((c) => c.title).join(', ')}.`
        );
      } else if (chunks.length === 0 && !foundAnyDest && lines.length === 0) {
        lines.push(
          `I could not find any verified published Wanderwise destination, attraction, or guide records matching "${userText.slice(0, 80)}".`
        );
      }
    }
  }

  if (searchDestResults.length > 0 && !foundAnyDest && lines.length === 0) {
    const queried = extractDestinationQueries(userText).join(', ') || userText.slice(0, 60);
    lines.push(
      `No verified published Wanderwise records were found for "${queried}". Try browsing published Indian destinations on the Discover page.`
    );
  }

  return lines.join('\n\n') || 'Completed your request using Wanderwise tools.';
}

function stripUntrustedWrapper(raw) {
  return String(raw || '')
    .replace(/^<untrusted_data[^>]*>\s*/i, '')
    .replace(/\s*<\/untrusted_data>$/i, '')
    .trim();
}

function extractObjectId(text) {
  const m = text.match(/\b[0-9a-fA-F]{24}\b/);
  return m ? m[0] : null;
}

function extractCategoryFilter(text) {
  for (const [cat, regex] of CATEGORY_PATTERNS) {
    if (regex.test(text)) return cat;
  }
  return null;
}

function extractActivityTagFilter(text) {
  for (const [tag, regex] of ACTIVITY_TAG_PATTERNS) {
    if (regex.test(text)) return tag;
  }
  return null;
}

function extractBudgetConstraint(text) {
  let budgetLevel = null;
  if (/\bbudget[-\s]?tier|budget[-\s]?friendly|low[-\s]?budget|backpacker\b/i.test(text)) {
    budgetLevel = 'BUDGET';
  } else if (/\bmoderate[-\s]?budget|mid[-\s]?range\b/i.test(text)) {
    budgetLevel = 'MODERATE';
  } else if (/\bluxury\b/i.test(text)) {
    budgetLevel = 'LUXURY';
  }

  let maxBudgetPerDay = null;
  let currency = null;

  const usdMatch =
    text.match(/(?:under|below|max|within)\s*\$\s*(\d+(?:\.\d+)?)/i) ||
    text.match(/(\d+(?:\.\d+)?)\s*USD/i);
  const inrMatch =
    text.match(/(?:under|below|max|within)\s*(?:₹|INR|Rs\.?)\s*(\d+(?:\.\d+)?)/i) ||
    text.match(/(\d+(?:\.\d+)?)\s*(?:INR|rupees?)/i);

  if (inrMatch) {
    maxBudgetPerDay = Number(inrMatch[1]);
    currency = 'INR';
  } else if (usdMatch) {
    maxBudgetPerDay = Number(usdMatch[1]);
    currency = 'USD';
  } else if (/\bUSD\b/i.test(text)) {
    currency = 'USD';
  } else if (/\bINR\b|₹/i.test(text)) {
    currency = 'INR';
  }

  return { budgetLevel, maxBudgetPerDay, currency };
}

function extractDestinationQueries(text) {
  const compareMatch = text.match(/compare\s+([a-zA-Z\s&-]+?)\s+(?:and|vs\.?|versus)\s+([a-zA-Z\s&-]+?)(?:\s+(?:for|on|in|about)\b|[?.!]|$)/i);
  if (compareMatch) {
    return [cleanPlacePhrase(compareMatch[1]), cleanPlacePhrase(compareMatch[2])].filter(Boolean);
  }

  const prepMatch = text.match(/\b(?:in|for|about|visit|visiting|to|at)\s+([A-Z][a-zA-Z-]+(?:\s+[A-Z][a-zA-Z-]+){0,2})/);
  if (prepMatch) {
    const cleaned = cleanPlacePhrase(prepMatch[1]);
    if (cleaned) return [cleaned];
  }

  const capWords = text.match(/\b[A-Z][a-zA-Z]{2,}(?:\s+[A-Z][a-zA-Z]{2,})?\b/g) || [];
  const filteredCaps = capWords
    .map(cleanPlacePhrase)
    .filter((w) => w && !STOP_WORDS.has(w.toLowerCase()));

  if (filteredCaps.length > 0) {
    return Array.from(new Set(filteredCaps)).slice(0, 2);
  }

  const lowercaseTokens = text
    .replace(/[^a-zA-Z\s]/g, ' ')
    .split(/\s+/)
    .map((w) => w.trim().toLowerCase())
    .filter((w) => w.length >= 4 && !STOP_WORDS.has(w));

  return lowercaseTokens.length > 0 ? [lowercaseTokens[0]] : [];
}

function cleanPlacePhrase(phrase) {
  const words = String(phrase || '')
    .replace(/[^a-zA-Z\s-]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter((w) => w && !STOP_WORDS.has(w.toLowerCase()));
  return words.join(' ').trim();
}

function safeParseJson(raw) {
  try {
    return JSON.parse(stripUntrustedWrapper(raw));
  } catch {
    return {};
  }
}
