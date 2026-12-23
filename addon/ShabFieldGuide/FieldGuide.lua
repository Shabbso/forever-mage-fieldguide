local frame
local markItems = {Warsong = 20558, Arathi = 20559, Alterac = 20560, Darkspear = 274895}
-- Only equipment named in the planner. Other possessions never enter the export.
local targets = {
    19141, 11122, 260308, 274444, 18468, 22231, 16683, 22267, 22268, 13968,
    11662, 11623, 13938, 16686, 18681, 22403, 18727, 16687, 280057, 280023,
    18497, 18385, 20037, 20036, 272453, 272454, 272455, 272456, 272457,
    272458, 272459, 272680, 272498, 272499, 272500, 272501, 272502, 272503,
    272504, 272505, 275239, 275229, 275242, 275243, 275238, 275241, 275240, 275244,
}
local quests = {7463, 7500, 4903, 4974, 4941, 6569, 6602, 8253}
local function list(values, predicate)
    local found = {}
    for _, id in ipairs(values) do
        if predicate(id) then found[#found + 1] = tostring(id) end
    end
    return "[" .. table.concat(found, ",") .. "]"
end

local function export()
    -- The public armory render identifies this Forever character by realm and character ID.
    if UnitGUID("player") ~= "Player-6923-0031D356" then
        return nil, "Log in on Shab So to export this character's plan."
    end
    local count = C_Item and C_Item.GetItemCount or GetItemCount
    if not count then return nil, "Item counts are unavailable in this client." end
    local fields = {'"version":1', '"character":"shab-so"', '"captured":' .. GetServerTime()}
    local marks = {}
    for name, id in pairs(markItems) do
        marks[#marks + 1] = string.format('"%s":%d', name, count(id, false))
    end
    fields[#fields + 1] = '"marks":{' .. table.concat(marks, ",") .. '}'
    fields[#fields + 1] = '"owned":' .. list(targets, function(id) return count(id, false) > 0 end)
    if C_QuestLog and C_QuestLog.IsQuestFlaggedCompleted then
        fields[#fields + 1] = '"completed":' .. list(quests, C_QuestLog.IsQuestFlaggedCompleted)
    end
    local currency = C_CurrencyInfo and C_CurrencyInfo.GetCurrencyInfo(1792)
    if currency and currency.quantity then fields[#fields + 1] = '"honor":' .. currency.quantity end
    if C_MajorFactions and C_MajorFactions.GetMajorFactionProgressionInfo and PVP_RANK_POINTS_FACTION_ID then
        local info = C_MajorFactions.GetMajorFactionProgressionInfo(PVP_RANK_POINTS_FACTION_ID)
        if info and info.renownLevel then fields[#fields + 1] = '"rank":' .. info.renownLevel end
    end
    return "{" .. table.concat(fields, ",") .. "}"
end

local function openExport()
    local text, message = export()
    if not text then print("Shab's Field Guide: " .. message); return end
    if not frame then
        frame = CreateFrame("Frame", "ShabFieldGuideExport", UIParent, "BackdropTemplate")
        frame:SetSize(470, 138)
        frame:SetPoint("CENTER")
        frame:SetFrameStrata("DIALOG")
        frame:EnableMouse(true)
        frame:SetBackdrop({bgFile = "Interface/Buttons/WHITE8X8"})
        frame:SetBackdropColor(0.08, 0.08, 0.13, 0.98)
        local title = frame:CreateFontString(nil, "OVERLAY", "GameFontNormalLarge")
        title:SetPoint("TOPLEFT", 18, -15)
        title:SetText("Shab's Field Guide")
        local tip = frame:CreateFontString(nil, "OVERLAY", "GameFontHighlight")
        tip:SetPoint("TOPLEFT", 18, -49)
        tip:SetText("Copy this report, then paste it into the guide's Armory & addon panel.")
        local box = CreateFrame("EditBox", nil, frame, "InputBoxTemplate")
        box:SetPoint("BOTTOMLEFT", 22, 19)
        box:SetSize(425, 30)
        box:SetAutoFocus(false)
        box:SetScript("OnEscapePressed", function() frame:Hide() end)
        frame.box = box
        local close = CreateFrame("Button", nil, frame, "UIPanelCloseButton")
        close:SetPoint("TOPRIGHT", -2, -2)
    end
    frame:Show()
    frame.box:SetText(text)
    frame.box:SetFocus()
    frame.box:HighlightText()
end

SLASH_SHABFIELDGUIDE1 = "/shabguide"
SlashCmdList.SHABFIELDGUIDE = openExport
