import React, { useState, useMemo, useEffect } from 'react';
import { useFestival } from '../context/FestivalContext';
import { Category, ResultItem } from '../types';
import { Search, ChevronDown, ChevronUp, AlertCircle, ArrowLeft, Trophy, Download, Share2, Copy, Check } from 'lucide-react';
import { renderPosterToCanvas, generatePosterShareCaption, renderPosterToBlob } from '../utils/posterRenderer';

interface PublishedResultsPageProps {
  initialCategory?: Category;
  initialEvent?: string;
  onClearFilter?: () => void;
}

export const PublishedResultsPage: React.FC<PublishedResultsPageProps> = ({
  initialCategory = 'All',
  initialEvent = 'All',
  onClearFilter
}) => {
  const { results = [], categories = [], eventSettings } = useFestival();
  const [selectedCategory, setSelectedCategory] = useState<Category>(initialCategory);
  const [selectedEvent, setSelectedEvent] = useState<string>(initialEvent);
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedEvent, setExpandedEvent] = useState<string | null>(initialEvent !== 'All' ? initialEvent : null);
  const [activeShareGroup, setActiveShareGroup] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [generatingKey, setGeneratingKey] = useState<string | null>(null);

  useEffect(() => {
    setSelectedCategory(initialCategory);
    setSelectedEvent(initialEvent);
    if (initialEvent !== 'All') {
      setExpandedEvent(initialEvent);
    }
  }, [initialCategory, initialEvent]);

  const handleDownloadPoster = async (group: { eventName: string; category: string; key: string; items: ResultItem[]; announcementNumber?: number }) => {
    try {
      setGeneratingKey(group.key);
      const canvas = document.createElement('canvas');
      const compIdx = group.announcementNumber || 1;
      const safeEvent = group.eventName || (group.items?.[0] as any)?.competitionName || (group.items?.[0] as any)?.eventName || 'Competition';
      const safeCategory = group.category || (group.items?.[0] as any)?.categoryName || (group.items?.[0] as any)?.category || 'General';

      await renderPosterToCanvas(
        canvas,
        group.items,
        eventSettings,
        safeEvent,
        safeCategory,
        compIdx
      );
      
      const dataUrl = canvas.toDataURL('image/jpeg', 0.95);
      const fileName = `Result_Poster_${safeCategory.replace(/[^a-zA-Z0-9]/g, '_')}_${safeEvent.replace(/[^a-zA-Z0-9]/g, '_')}.jpg`;
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch (err) {
      console.error("Failed to download HD poster", err);
    } finally {
      setGeneratingKey(null);
    }
  };

  const handleSharePoster = async (group: { eventName: string; category: string; key: string; items: ResultItem[]; announcementNumber?: number }) => {
    const compIdx = group.announcementNumber || 1;
    const safeEvent = group.eventName || (group.items?.[0] as any)?.competitionName || (group.items?.[0] as any)?.eventName || 'Competition';
    const safeCategory = group.category || (group.items?.[0] as any)?.categoryName || (group.items?.[0] as any)?.category || 'General';

    const caption = generatePosterShareCaption(
      safeEvent,
      safeCategory,
      compIdx,
      group.items,
      eventSettings
    );
    const cleanCat = safeCategory.replace(/[^\w\s-]/gi, '').trim().replace(/\s+/g, '_');
    const cleanEvent = safeEvent.replace(/[^\w\s-]/gi, '').trim().replace(/\s+/g, '_');
    const fileName = `Result_Poster_${cleanCat}_${cleanEvent}.jpg`;

    try {
      const { blob } = await renderPosterToBlob(
        group.items,
        eventSettings,
        safeEvent,
        safeCategory,
        compIdx
      );
      const file = new File([blob], fileName, { type: 'image/jpeg' });

      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: `🏆 ${safeEvent} (${safeCategory}) Result`,
          text: caption,
          files: [file]
        });
        return;
      }
    } catch (err: any) {
      if (err.name === 'AbortError') return;
      console.warn('Native image file share failed:', err);
    }

    // Fallback: Download JPG & copy caption & open popup
    handleDownloadPoster(group);
    if (navigator.clipboard) {
      navigator.clipboard.writeText(caption);
      setCopiedKey(group.key);
      setTimeout(() => setCopiedKey(null), 2500);
    }
    setActiveShareGroup(activeShareGroup === group.key ? null : group.key);
  };

  const handleCopyLink = (group: { eventName: string; category: string; key: string; items: ResultItem[]; announcementNumber?: number }) => {
    const compIdx = group.announcementNumber || 1;
    const safeEvent = group.eventName || (group.items?.[0] as any)?.competitionName || (group.items?.[0] as any)?.eventName || 'Competition';
    const safeCategory = group.category || (group.items?.[0] as any)?.categoryName || (group.items?.[0] as any)?.category || 'General';
    const caption = generatePosterShareCaption(
      safeEvent,
      safeCategory,
      compIdx,
      group.items,
      eventSettings
    );
    if (navigator.clipboard) {
      navigator.clipboard.writeText(caption);
      setCopiedKey(group.key);
      setTimeout(() => setCopiedKey(null), 2000);
    }
  };

  // Group all results by unique competition (competitionId or eventName + category)
  // Sort by announcement number descending: latest announced at TOP of page
  const groupedEvents = useMemo(() => {
    const map = new Map<string, { key: string; eventName: string; category: string; competitionId?: string; items: ResultItem[]; latestUpdatedAt: string; announcementNumber: number }>();
    
    // Filter to valid published ranks (Rank 1, 2, 3)
    const validResults = (results || []).filter(r => r.rank !== undefined && Number(r.rank) > 0 && Number(r.rank) <= 3);
    
    validResults.forEach((res) => {
      const eventName = res.eventName || (res as any).competitionName || (res as any).program || 'Competition';
      const category = res.category || (res as any).categoryName || 'General';
      const key = res.competitionId || `${eventName}__${category}`;
      const updatedAt = (res as any).updatedAt || res.raw?.updatedAt || res.raw?.createdAt || '';
      const announcementNumber = Number((res as any).announcementNumber || (res.raw as any)?.announcementNumber || 0);

      if (!map.has(key)) {
        map.set(key, {
          key,
          eventName,
          category,
          competitionId: res.competitionId,
          items: [],
          latestUpdatedAt: updatedAt,
          announcementNumber
        });
      }
      const group = map.get(key)!;
      group.items.push(res);
      if (announcementNumber > 0 && (!group.announcementNumber || group.announcementNumber <= 0)) {
        group.announcementNumber = announcementNumber;
      }
      if (updatedAt > group.latestUpdatedAt) {
        group.latestUpdatedAt = updatedAt;
      }
    });

    const groups = Array.from(map.values());
    const hasBackendNumbers = groups.some(g => g.announcementNumber > 0);
    if (hasBackendNumbers) {
      // Sort descending so highest announcement number (latest announced) appears at the top
      return groups.sort((a, b) => b.announcementNumber - a.announcementNumber);
    }
    
    // Fallback if no announcement numbers were attached
    const sorted = groups.sort((a, b) => 
      a.latestUpdatedAt.localeCompare(b.latestUpdatedAt)
    );
    sorted.forEach((group, idx) => {
      group.announcementNumber = idx + 1;
    });
    return sorted.reverse();
  }, [results]);

  // Filtered grouped events
  const filteredEvents = useMemo(() => {
    return groupedEvents.filter((group) => {
      const gEvent = String(group.eventName || '').toLowerCase();
      const gCat = String(group.category || '').toLowerCase();
      const sEvent = String(selectedEvent || '').toLowerCase();
      const q = String(searchQuery || '').trim().toLowerCase();

      const matchesCategory = selectedCategory === 'All' || group.category === selectedCategory;
      const matchesEvent = selectedEvent === 'All' || gEvent === sEvent;
      const matchesQuery =
        q === '' ||
        gEvent.includes(q) ||
        gCat.includes(q) ||
        group.items.some((i) => {
          const pName = String(i.participantName || (i as any).candidateName || (i as any).name || (i as any).teamName || '').toLowerCase();
          const cNum = String(i.codeNumber ?? (i as any).chestNumber ?? (i as any).chestNo ?? (i as any).teamNumber ?? '').toLowerCase();
          const dept = String(i.department || (i as any).unitName || (i as any).team || (i as any).teamName || '').toLowerCase();
          return pName.includes(q) || cNum.includes(q) || dept.includes(q);
        });

      return matchesCategory && matchesEvent && matchesQuery;
    });
  }, [groupedEvents, selectedCategory, selectedEvent, searchQuery]);

  const toggleEvent = (eventName: string) => {
    setExpandedEvent(expandedEvent === eventName ? null : eventName);
  };

  const hasSpecificEventSelected = selectedEvent !== 'All';
  const isSelectedEventPublished = hasSpecificEventSelected && filteredEvents.length > 0;

  return (
    <div className="min-h-screen bg-[#0D0D0F] text-white pt-20 sm:pt-24 pb-16 font-sans selection:bg-[#DC2626]">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Page Header */}
        <div className="mb-6 border-b border-[#2A2A30] pb-6 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <span style={{ color: 'var(--color-primary-accent)' }} className="font-mono text-[10px] font-bold tracking-[0.25em] uppercase mb-1 block">
              PUBLISHED RESULTS
            </span>
            <h1 className="text-2xl sm:text-4xl font-extrabold text-white tracking-tight mb-2 font-sans">
              Results Standings
            </h1>
            <p className="text-zinc-400 text-xs sm:text-sm max-w-2xl leading-relaxed font-sans">
              Every published result from {eventSettings?.festivalName || 'the festival'}. Results stream in live as the juries sign them off.
            </p>

            <div style={{ color: 'var(--color-primary-accent)', borderColor: 'var(--color-primary-accent)' }} className="inline-block bg-[#1B1B1F] border px-3 py-1 rounded-full text-[11px] font-mono font-bold tracking-wider uppercase mt-3">
              {groupedEvents.length} COMPETITIONS PUBLISHED
            </div>
          </div>

          {hasSpecificEventSelected && (
            <button
              onClick={() => {
                setSelectedEvent('All');
                setSelectedCategory('All');
                if (onClearFilter) onClearFilter();
              }}
              style={{ backgroundColor: 'var(--color-primary-accent)' }}
              className="px-3.5 py-2 hover:opacity-90 text-white text-xs font-mono font-bold uppercase rounded-xl transition-all flex items-center gap-2 self-start sm:self-end cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Show All Competitions</span>
            </button>
          )}
        </div>

        {/* Search & Filter Bar */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 mb-6">
          <div className="sm:col-span-8 relative">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500" />
            <input
              type="text"
              placeholder="Search competition or category..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-[#161619] border border-[#2D2D35] focus:border-white rounded-xl pl-10 pr-4 py-2.5 text-xs text-white font-mono placeholder:text-zinc-500 focus:outline-none transition-colors"
            />
          </div>

          <div className="sm:col-span-4 relative">
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value as Category)}
              className="w-full bg-[#161619] border border-[#2D2D35] focus:border-white rounded-xl px-3.5 py-2.5 text-xs text-white font-mono appearance-none focus:outline-none transition-colors pr-10 cursor-pointer"
            >
              <option value="All">All categories</option>
              {categories.map(c => (
                <option key={c.name} value={c.name}>{c.name}</option>
              ))}
            </select>
            <ChevronDown className="w-4 h-4 text-zinc-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>
        </div>

        {hasSpecificEventSelected && !isSelectedEventPublished && (
          <div style={{ borderColor: 'var(--color-primary-accent)' }} className="bg-[#181214] border rounded-xl p-6 text-center max-w-xl mx-auto shadow-xl space-y-3 my-6">
            <div style={{ backgroundColor: 'var(--color-primary-accent)', color: '#ffffff' }} className="w-10 h-10 rounded-full flex items-center justify-center mx-auto">
              <AlertCircle className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-white font-sans">
                Result Not Published Yet
              </h3>
              <p className="text-zinc-300 text-xs font-mono mt-1 leading-relaxed">
                Official results for <span style={{ color: 'var(--color-primary-accent)' }} className="font-bold">"{selectedEvent}"</span> have not been published by the jury yet.
              </p>
            </div>
            <button
              onClick={() => {
                setSelectedEvent('All');
                if (onClearFilter) onClearFilter();
              }}
              style={{ backgroundColor: 'var(--color-primary-accent)' }}
              className="px-4 py-2 hover:opacity-90 text-white text-xs font-mono font-bold uppercase rounded-xl shadow transition-all cursor-pointer inline-block mt-2"
            >
              View All Published Results
            </button>
          </div>
        )}

        {/* Results List */}
        <div className="space-y-3">
          {filteredEvents.map((group, index) => {
            const isExpanded = expandedEvent === group.key || hasSpecificEventSelected;
            const itemNumber = (group as any).announcementNumber || (filteredEvents.length - index);

            return (
              <div
                key={group.key}
                className="bg-[#161619] border border-[#2A2A32] rounded-xl overflow-hidden shadow-md transition-all"
              >
                <button
                  type="button"
                  onClick={() => toggleEvent(group.key)}
                  className="w-full p-3.5 sm:p-4 flex items-center justify-between hover:bg-[#1C1C21] transition-colors text-left cursor-pointer"
                >
                  <div className="flex items-center gap-3">
                    <div style={{ color: 'var(--color-primary-accent)', borderColor: 'var(--color-primary-accent)' }} className="w-8 h-8 rounded-lg bg-[#222228] border flex items-center justify-center font-mono font-bold text-xs">
                      {itemNumber}
                    </div>
                    <div>
                      <h3 className="text-base sm:text-lg font-bold text-white font-competition-title tracking-snug">
                        {group.eventName}
                      </h3>
                      <p className="text-[11px] text-zinc-400 font-mono mt-0.5">
                        {group.category} · {group.items[0]?.participationType || ((group.eventName || '').toLowerCase().includes('group') || (group.eventName || '').toLowerCase().includes('team') || (group.eventName || '').toLowerCase().includes('choral') ? 'Group' : 'Individual')}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    {isExpanded ? (
                      <ChevronUp className="w-5 h-5" style={{ color: 'var(--color-primary-accent)' }} />
                    ) : (
                      <ChevronDown className="w-5 h-5 text-zinc-400" />
                    )}
                  </div>
                </button>

                {isExpanded && (
                  <div className="p-2 sm:p-4 bg-[#111114] border-t border-[#25252D] overflow-x-auto">
                    <table className="w-full text-left text-xs font-mono">
                      <thead>
                        <tr className="border-b border-[#2A2A35] text-[10px] text-zinc-400 font-bold uppercase tracking-wider">
                          <th className="py-2.5 px-4 w-16 text-center">RANK</th>
                          <th className="py-2.5 px-4">PARTICIPANT</th>
                          <th className="py-2.5 px-4">TEAM</th>
                          <th className="py-2.5 px-4 text-right">GRADE / POINTS</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#202028]">
                        {group.items
                          .sort((a, b) => a.rank - b.rank)
                          .map((res) => {
                            const isFirst = res.rank === 1;
                            return (
                              <tr key={res.id} className="hover:bg-white/5 transition-colors">
                                <td className="py-3 px-4 text-center font-extrabold text-sm">
                                  {isFirst ? (
                                    <span style={{ color: 'var(--color-primary-accent)' }} className="inline-flex items-center justify-center gap-1 font-black">
                                      <Trophy className="w-4 h-4" style={{ color: 'var(--color-primary-accent)' }} /> 1
                                    </span>
                                  ) : (
                                    <span className="text-zinc-300 font-bold">{res.rank}</span>
                                  )}
                                </td>
                                <td className="py-3 px-4">
                                  <div
                                    style={isFirst ? { color: 'var(--color-primary-accent)' } : {}}
                                    className={`font-sans text-xs sm:text-sm font-extrabold uppercase tracking-wide ${isFirst ? '' : 'text-white'
                                      }`}
                                  >
                                    {res.participantName || (res as any).teamName || (res as any).candidateName || (res as any).department || 'Team'}
                                  </div>
                                </td>
                                <td className="py-3 px-4 text-zinc-300 font-sans text-xs font-medium">
                                  {res.department || (res as any).unitName || (res as any).team || (res as any).teamName || ''}
                                </td>
                                <td className="py-3 px-4 text-right">
                                    {(() => {
                                      const rawVal = res.totalMark ?? res.marks ?? res.averageMark ?? (res as any).totalMarks ?? (res.raw ? (res.raw.averageMark ?? res.raw.totalMark) : 0);
                                      const m = Number(rawVal) || 0;
                                      const isGroup = (res as any).participationType === 'Group' || (res as any).participationType === 'group' || !!(res as any).teamId;
                                                                            let g = res.grade;
                                      if (!g && m > 0) {
                                        if (m >= 90) g = 'A+';
                                        else if (m >= 70) g = 'A';
                                        else if (m >= 60) g = 'B';
                                        else if (m >= 50) g = 'C';
                                        else g = '';
                                      }
                                      const isGradeSystem = eventSettings?.gradeSystemEnabled !== false;
                                      const isCombinedSystem = eventSettings?.combineGradeAndRankPoints === true || (Number(eventSettings?.globalPointsRank1) > 0 && isGradeSystem);
                                      const pointDistributionMode = eventSettings?.pointDistributionMode || (eventSettings?.categorySpecificGradesEnabled ? 'category_wise' : 'team_size');
                                      const pts = (res.points !== undefined && res.points !== null && !isNaN(Number(res.points))) ? Number(res.points) : (() => {
                                        let gradePoints = 0;
                                        if (isGradeSystem && m > 0 && g) {
                                          if (pointDistributionMode === 'team_size') {
                                            const tiers = (eventSettings?.teamSizePointTiers && Array.isArray(eventSettings.teamSizePointTiers) && eventSettings.teamSizePointTiers.length > 0)
                                              ? eventSettings.teamSizePointTiers
                                              : [
                                                { id: 'tier_ind', name: '1 Member', minMembers: 1, maxMembers: 1, pointsAPlus: 6, pointsA: 5, pointsB: 3, pointsC: 1 },
                                                { id: 'tier_2', name: '2 Members', minMembers: 2, maxMembers: 2, pointsAPlus: 7, pointsA: 6, pointsB: 4, pointsC: 2 },
                                                { id: 'tier_3', name: '3 Members', minMembers: 3, maxMembers: 3, pointsAPlus: 10, pointsA: 9, pointsB: 6, pointsC: 3 },
                                                { id: 'tier_4_5', name: '4-5 Members', minMembers: 4, maxMembers: 5, pointsAPlus: 18, pointsA: 15, pointsB: 10, pointsC: 5 },
                                                { id: 'tier_10', name: '10 Members', minMembers: 10, maxMembers: 10, pointsAPlus: 25, pointsA: 20, pointsB: 12, pointsC: 6 },
                                                { id: 'tier_project', name: 'Project', minMembers: 1, maxMembers: 99, matchKeywords: ['project', 'പ്രോജക്ട്'], pointsAPlus: 25, pointsA: 20, pointsB: 12, pointsC: 6 },
                                                { id: 'tier_vlog', name: 'Vlog', minMembers: 1, maxMembers: 99, matchKeywords: ['vlog', 'social story'], pointsAPlus: 25, pointsA: 20, pointsB: 12, pointsC: 6 }
                                              ];
                                            const compName = (res.eventName || (res as any).competitionName || '').toLowerCase();
                                            const teamSize = Number((res as any).teamSize) || (isGroup ? 2 : 1);
                                            let matchedTier = tiers.find((t: any) => Array.isArray(t.matchKeywords) && t.matchKeywords.some((kw: string) => compName.includes(kw.toLowerCase())));
                                            if (!matchedTier) matchedTier = tiers.find((t: any) => teamSize >= t.minMembers && teamSize <= t.maxMembers);
                                            if (!matchedTier) matchedTier = teamSize === 1 ? tiers[0] : (tiers.find((t: any) => t.minMembers > 1) || tiers[0]);
                                            if (matchedTier) {
                                              if (g === 'A+') gradePoints = matchedTier.pointsAPlus;
                                              else if (g === 'A') gradePoints = matchedTier.pointsA;
                                              else if (g === 'B+' || g === 'B') gradePoints = matchedTier.pointsB;
                                              else if (g === 'C+' || g === 'C') gradePoints = matchedTier.pointsC;
                                            }
                                          } else {
                                            let matrix = eventSettings?.gradeMatrix && Array.isArray(eventSettings.gradeMatrix) && eventSettings.gradeMatrix.length > 0 ? eventSettings.gradeMatrix : [];
                                            if (eventSettings?.categorySpecificGradesEnabled && res.categoryId && eventSettings?.categoryGradeMatrices?.[res.categoryId]) {
                                              matrix = eventSettings.categoryGradeMatrices[res.categoryId];
                                            }
                                            const sorted = [...matrix].sort((a: any, b: any) => Number(b.minMark) - Number(a.minMark));
                                            for (const row of sorted) {
                                              if (m >= Number(row.minMark)) {
                                                if (!isGroup || teamSize === 1) {
                                                  gradePoints = Number(row.indPoints) || 0;
                                                } else if (teamSize === 2) {
                                                  gradePoints = (row.group2Points !== undefined && row.group2Points !== null) ? Number(row.group2Points) : (Number(row.groupPoints) || 0);
                                                } else if (teamSize === 3) {
                                                  gradePoints = (row.group3Points !== undefined && row.group3Points !== null) ? Number(row.group3Points) : (Number(row.groupPoints) || 0);
                                                } else if (teamSize === 4 || teamSize === 5) {
                                                  gradePoints = (row.group4_5Points !== undefined && row.group4_5Points !== null) ? Number(row.group4_5Points) : (Number(row.groupPoints) || 0);
                                                } else if (teamSize >= 10) {
                                                  gradePoints = (row.group10Points !== undefined && row.group10Points !== null) ? Number(row.group10Points) : (row.group4_5Points !== undefined ? Number(row.group4_5Points) : (Number(row.groupPoints) || 0));
                                                } else {
                                                  gradePoints = (row.group4_5Points !== undefined && row.group4_5Points !== null) ? Number(row.group4_5Points) : (Number(row.groupPoints) || 0);
                                                }
                                                break;
                                              }
                                            }
                                          }
                                        }

                                        let rankPoints = 0;
                                        if (!isGradeSystem || isCombinedSystem) {
                                          if (res.rank === 1) rankPoints = Number(eventSettings?.globalPointsRank1) || 5;
                                          else if (res.rank === 2) rankPoints = Number(eventSettings?.globalPointsRank2) || 3;
                                          else if (res.rank === 3) rankPoints = Number(eventSettings?.globalPointsRank3) || 1;
                                          else if (res.rank && res.rank >= 4 && res.rank <= 10) rankPoints = Number((eventSettings as any)?.['globalPointsRank' + res.rank]) || 0;
                                        }

                                        if (isGradeSystem && isCombinedSystem) {
                                          return gradePoints + rankPoints;
                                        }
                                        if (isGradeSystem) {
                                          return gradePoints;
                                        }
                                        return rankPoints;
                                      })();
                                        return (
                                          <div className="flex flex-col items-end gap-0.5">
                                            {g ? (
                                              <span className="inline-flex items-center justify-center px-2 py-0.5 rounded border border-[#3F3F46] bg-[#18181B] text-[11px] font-mono font-bold text-emerald-400 min-w-[28px] shadow-xs">
                                                {g}
                                              </span>
                                            ) : (
                                              <span className="inline-flex items-center justify-center px-2 py-0.5 rounded border border-zinc-800 bg-zinc-900/50 text-[10px] font-mono text-zinc-500 min-w-[28px]">
                                                —
                                              </span>
                                            )}
                                            <span className="text-[10px] text-zinc-400 font-mono">
                                              {pts > 0 ? `${pts} points` : '0 points'}
                                            </span>
                                          </div>
                                        );
                                    })()}
                                  </td>
                              </tr>
                            );
                          })}
                      </tbody>
                    </table>

                    <div className="px-4 pb-2 pt-4 bg-[#111114] flex items-center gap-3 border-t border-[#202028] mt-2 relative">
                      <button 
                        disabled={generatingKey === group.key}
                        onClick={(e) => { e.stopPropagation(); handleDownloadPoster(group); }}
                        style={{ color: 'var(--color-primary-accent)', borderColor: 'var(--color-primary-accent)' }}
                        className="flex items-center gap-1.5 px-3.5 py-1.5 bg-white/5 hover:bg-white/10 border rounded-md text-xs font-bold font-mono uppercase transition-colors cursor-pointer shadow-sm disabled:opacity-50"
                      >
                        <Download className={`w-3.5 h-3.5 ${generatingKey === group.key ? 'animate-bounce' : ''}`} />
                        <span>{generatingKey === group.key ? 'Rendering HD...' : 'Download HD Poster'}</span>
                      </button>
                      <button 
                        disabled={generatingKey === group.key}
                        onClick={(e) => { e.stopPropagation(); handleSharePoster(group); }}
                        className="flex items-center gap-1.5 px-3.5 py-1.5 bg-white/5 hover:bg-white/10 text-zinc-300 border border-white/10 rounded-md text-xs font-bold font-mono uppercase transition-colors cursor-pointer shadow-sm disabled:opacity-50"
                      >
                        <Share2 className="w-3.5 h-3.5" />
                        <span>Share</span>
                      </button>

                      {/* Share Menu Popup */}
                      {activeShareGroup === group.key && (
                        <div className="absolute bottom-full left-32 mb-2 w-56 bg-[#1C1C21] border border-[#33333D] rounded-xl p-2 shadow-2xl z-50">
                          <button
                            onClick={(e) => { e.stopPropagation(); handleCopyLink(group); }}
                            className="w-full text-left px-3 py-2 text-xs font-mono text-zinc-300 hover:text-white hover:bg-white/5 rounded-lg transition-colors flex items-center gap-2 cursor-pointer"
                          >
                            {copiedKey === group.key ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                            {copiedKey === group.key ? 'Caption Copied!' : 'Copy Result Caption'}
                          </button>
                          <a
                            href={`https://api.whatsapp.com/send?text=${encodeURIComponent(generatePosterShareCaption(group.eventName, group.category, group.announcementNumber || 1, group.items, eventSettings))}`}
                            target="_blank"
                            rel="noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="w-full text-left px-3 py-2 text-xs font-mono text-zinc-300 hover:text-white hover:bg-[#25D366]/20 rounded-lg transition-colors flex items-center gap-2 mt-1"
                          >
                            <Share2 className="w-3.5 h-3.5 text-[#25D366]" />
                            Share on WhatsApp
                          </a>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}

          {!hasSpecificEventSelected && filteredEvents.length === 0 && (
            <div className="text-center py-12 bg-[#161619] border border-[#2A2A32] rounded-xl text-zinc-400 font-mono text-xs">
              No published results match your search query.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
