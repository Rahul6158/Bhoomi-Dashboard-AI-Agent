# **Conversational AI Dashboard Assistant — Architecture**

Your requirement is now clearer: you want an **AI agent embedded inside an existing dashboard that can talk to users, understand their requests, analyze data, and perform actions on the dashboard.**

This is more capable than a normal chatbot.

Think of it as a personal data analyst who sits inside the dashboard.

A user should be able to speak or type a request, and the assistant should be able to:

1. Understand what the user is asking.
2. Retrieve relevant dashboard data.
3. Explain analytics and trends.
4. Generate graphs when requested.
5. Change dashboard filters and date ranges.
6. Navigate between dashboard sections.
7. Execute approved dashboard actions.
8. Respond using natural voice.
9. Remember the conversation context for follow-up requests.

For example:

| User says                             | Assistant does                           |
| ------------------------------------- | ---------------------------------------- |
| "Show pending applications."          | Retrieves and displays pending data.     |
| "Compare this month with last month." | Calculates and displays a comparison.    |
| "Show it as a bar chart."             | Changes the visualization.               |
| "Filter to Guntur."                   | Applies the municipality filter.         |
| "Open the SLA dashboard."             | Navigates to the SLA dashboard.          |
| "Why are applications delayed?"       | Investigates processing and SLA data.    |
| "Refresh the dashboard."              | Triggers the approved refresh operation. |
| "Explain this graph to me."           | Explains the currently selected graph.   |

The important difference is that the assistant doesn't just generate answers. It can invoke functions that actually change the dashboard.

## **1. Recommended architecture**

I recommend a **tool-driven conversational agent architecture using Gemini Function Calling + Gemini Live API + FastAPI**.

Recommended architecture

\#chatgpt-mermaid-\_r_1ab\_{font-family:-apple-system-body,ui-sans-serif,-apple-system,system-ui,"Segoe UI",Helvetica,"Apple Color Emoji",Arial,sans-serif,"Segoe UI Emoji","Segoe UI Symbol";font-size:16px;fill:rgb(237, 237, 237);}@keyframes edge-animation-frame{from{stroke-dashoffset:0;}}@keyframes dash{to{stroke-dashoffset:0;}}#chatgpt-mermaid-\_r_1ab\_ .edge-animation-slow{stroke-dasharray:9,5!important;stroke-dashoffset:900;animation:dash 50s linear infinite;stroke-linecap:round;}#chatgpt-mermaid-\_r_1ab\_ .edge-animation-fast{stroke-dasharray:9,5!important;stroke-dashoffset:900;animation:dash 20s linear infinite;stroke-linecap:round;}#chatgpt-mermaid-\_r_1ab\_ .error-icon{fill:rgb(48, 48, 48);}#chatgpt-mermaid-\_r_1ab\_ .error-text{fill:rgb(237, 237, 237);stroke:rgb(237, 237, 237);}#chatgpt-mermaid-\_r_1ab\_ .edge-thickness-normal{stroke-width:1px;}#chatgpt-mermaid-\_r_1ab\_ .edge-thickness-thick{stroke-width:3.5px;}#chatgpt-mermaid-\_r_1ab\_ .edge-pattern-solid{stroke-dasharray:0;}#chatgpt-mermaid-\_r_1ab\_ .edge-thickness-invisible{stroke-width:0;fill:none;}#chatgpt-mermaid-\_r_1ab\_ .edge-pattern-dashed{stroke-dasharray:3;}#chatgpt-mermaid-\_r_1ab\_ .edge-pattern-dotted{stroke-dasharray:2;}#chatgpt-mermaid-\_r_1ab\_ .marker{fill:rgb(175, 175, 175);stroke:rgb(175, 175, 175);}#chatgpt-mermaid-\_r_1ab\_ .marker.cross{stroke:rgb(175, 175, 175);}#chatgpt-mermaid-\_r_1ab\_ svg{font-family:-apple-system-body,ui-sans-serif,-apple-system,system-ui,"Segoe UI",Helvetica,"Apple Color Emoji",Arial,sans-serif,"Segoe UI Emoji","Segoe UI Symbol";font-size:16px;}#chatgpt-mermaid-\_r_1ab\_ p{margin:0;}#chatgpt-mermaid-\_r_1ab\_ .label{font-family:-apple-system-body,ui-sans-serif,-apple-system,system-ui,"Segoe UI",Helvetica,"Apple Color Emoji",Arial,sans-serif,"Segoe UI Emoji","Segoe UI Symbol";color:rgb(237, 237, 237);}#chatgpt-mermaid-\_r_1ab\_ .cluster-label text{fill:rgb(237, 237, 237);}#chatgpt-mermaid-\_r_1ab\_ .cluster-label span{color:rgb(237, 237, 237);}#chatgpt-mermaid-\_r_1ab\_ .cluster-label span p{background-color:transparent;}#chatgpt-mermaid-\_r_1ab\_ .label text,#chatgpt-mermaid-\_r_1ab\_ span{fill:rgb(237, 237, 237);color:rgb(237, 237, 237);}#chatgpt-mermaid-\_r_1ab\_ .node rect,#chatgpt-mermaid-\_r_1ab\_ .node circle,#chatgpt-mermaid-\_r_1ab\_ .node ellipse,#chatgpt-mermaid-\_r_1ab\_ .node polygon,#chatgpt-mermaid-\_r_1ab\_ .node path{fill:rgb(9, 23, 44);stroke:rgb(31, 78, 148);stroke-width:1px;}#chatgpt-mermaid-\_r_1ab\_ .rough-node .label text,#chatgpt-mermaid-\_r_1ab\_ .node .label text,#chatgpt-mermaid-\_r_1ab\_ .image-shape .label,#chatgpt-mermaid-\_r_1ab\_ .icon-shape .label{text-anchor:middle;}#chatgpt-mermaid-\_r_1ab\_ .node .katex path{fill:#000;stroke:#000;stroke-width:1px;}#chatgpt-mermaid-\_r_1ab\_ .rough-node .label,#chatgpt-mermaid-\_r_1ab\_ .node .label,#chatgpt-mermaid-\_r_1ab\_ .image-shape .label,#chatgpt-mermaid-\_r_1ab\_ .icon-shape .label{text-align:center;}#chatgpt-mermaid-\_r_1ab\_ .node.clickable{cursor:pointer;}#chatgpt-mermaid-\_r_1ab\_ .root .anchor path{fill:rgb(175, 175, 175)!important;stroke-width:0;stroke:rgb(175, 175, 175);}#chatgpt-mermaid-\_r_1ab\_ .arrowheadPath{fill:rgb(175, 175, 175);}#chatgpt-mermaid-\_r_1ab\_ .edgePath .path{stroke:rgb(175, 175, 175);stroke-width:1px;}#chatgpt-mermaid-\_r_1ab\_ .flowchart-link{stroke:rgb(175, 175, 175);fill:none;}#chatgpt-mermaid-\_r_1ab\_ .edgeLabel{background-color:rgb(0, 0, 0);text-align:center;}#chatgpt-mermaid-\_r_1ab\_ .edgeLabel p{background-color:rgb(0, 0, 0);}#chatgpt-mermaid-\_r_1ab\_ .edgeLabel rect{opacity:0.5;background-color:rgb(0, 0, 0);fill:rgb(0, 0, 0);}#chatgpt-mermaid-\_r_1ab\_ .labelBkg{background-color:rgba(0, 0, 0, 0.5);}#chatgpt-mermaid-\_r_1ab\_ .cluster rect{fill:rgb(48, 48, 48);stroke:rgba(255, 255, 255, 0.15);stroke-width:1px;}#chatgpt-mermaid-\_r_1ab\_ .cluster text{fill:rgb(237, 237, 237);}#chatgpt-mermaid-\_r_1ab\_ .cluster span{color:rgb(237, 237, 237);}#chatgpt-mermaid-\_r_1ab\_ div.mermaidTooltip{position:absolute;text-align:center;max-width:200px;padding:2px;font-family:-apple-system-body,ui-sans-serif,-apple-system,system-ui,"Segoe UI",Helvetica,"Apple Color Emoji",Arial,sans-serif,"Segoe UI Emoji","Segoe UI Symbol";font-size:12px;background:rgb(48, 48, 48);border:1px solid rgba(255, 255, 255, 0.15);border-radius:2px;pointer-events:none;z-index:100;}#chatgpt-mermaid-\_r_1ab\_ .flowchartTitleText{text-anchor:middle;font-size:18px;fill:rgb(237, 237, 237);}#chatgpt-mermaid-\_r_1ab\_ rect.text{fill:none;stroke-width:0;}#chatgpt-mermaid-\_r_1ab\_ .icon-shape,#chatgpt-mermaid-\_r_1ab\_ .image-shape{background-color:rgb(0, 0, 0);text-align:center;}#chatgpt-mermaid-\_r_1ab\_ .icon-shape p,#chatgpt-mermaid-\_r_1ab\_ .image-shape p{background-color:rgb(0, 0, 0);padding:2px;}#chatgpt-mermaid-\_r_1ab\_ .icon-shape .label rect,#chatgpt-mermaid-\_r_1ab\_ .image-shape .label rect{opacity:0.5;background-color:rgb(0, 0, 0);fill:rgb(0, 0, 0);}#chatgpt-mermaid-\_r_1ab\_ .label-icon{display:inline-block;height:1em;overflow:visible;vertical-align:-0.125em;}#chatgpt-mermaid-\_r_1ab\_ .node .label-icon path{fill:currentColor;stroke:revert;stroke-width:revert;}#chatgpt-mermaid-\_r_1ab\_ .node .neo-node{stroke:rgb(31, 78, 148);}#chatgpt-mermaid-\_r_1ab\_ [data-look="neo"].node rect,#chatgpt-mermaid-\_r_1ab\_ [data-look="neo"].cluster rect,#chatgpt-mermaid-\_r_1ab\_ [data-look="neo"].node polygon{stroke:url(#chatgpt-mermaid-\_r_1ab\_-gradient);filter:drop-shadow( 1px 2px 2px rgba(185,185,185,1));}#chatgpt-mermaid-\_r_1ab\_ [data-look="neo"].swimlane.cluster rect{filter:none;}#chatgpt-mermaid-\_r_1ab\_ [data-look="neo"].node path{stroke:url(#chatgpt-mermaid-\_r_1ab\_-gradient);stroke-width:1px;}#chatgpt-mermaid-\_r_1ab\_ [data-look="neo"].node .outer-path{filter:drop-shadow( 1px 2px 2px rgba(185,185,185,1));}#chatgpt-mermaid-\_r_1ab\_ [data-look="neo"].node .neo-line path{stroke:rgb(31, 78, 148);filter:none;}#chatgpt-mermaid-\_r_1ab\_ [data-look="neo"].node circle{stroke:url(#chatgpt-mermaid-\_r_1ab\_-gradient);filter:drop-shadow( 1px 2px 2px rgba(185,185,185,1));}#chatgpt-mermaid-\_r_1ab\_ [data-look="neo"].node circle .state-start{fill:#000000;}#chatgpt-mermaid-\_r_1ab\_ [data-look="neo"].icon-shape .icon{fill:url(#chatgpt-mermaid-\_r_1ab\_-gradient);filter:drop-shadow( 1px 2px 2px rgba(185,185,185,1));}#chatgpt-mermaid-\_r_1ab\_ [data-look="neo"].icon-shape .icon-neo path{stroke:url(#chatgpt-mermaid-\_r_1ab\_-gradient);filter:drop-shadow( 1px 2px 2px rgba(185,185,185,1));}#chatgpt-mermaid-\_r_1ab\_ .node text{font-size:14px;font-weight:600;letter-spacing:normal;fill:rgb(153, 206, 255);}#chatgpt-mermaid-\_r_1ab\_ .edgeLabels text{font-size:13px;font-weight:600;letter-spacing:-0.08px;fill:rgb(153, 206, 255);}#chatgpt-mermaid-\_r_1ab\_ .node tspan[font-weight="normal"],#chatgpt-mermaid-\_r_1ab\_ .edgeLabels tspan[font-weight="normal"]{font-weight:600;}#chatgpt-mermaid-\_r_1ab\_ .edgeLabel .label rect{opacity:1;rx:13px;ry:13px;fill:rgb(0, 14, 26);stroke:rgb(26, 62, 95);stroke-width:1px;}#chatgpt-mermaid-\_r_1ab\_ .node rect,#chatgpt-mermaid-\_r_1ab\_ .node circle,#chatgpt-mermaid-\_r_1ab\_ .node ellipse,#chatgpt-mermaid-\_r_1ab\_ .node polygon,#chatgpt-mermaid-\_r_1ab\_ .node path{fill:rgb(0, 40, 77);stroke:rgba(255, 255, 255, 0.1);stroke-width:1px;}#chatgpt-mermaid-\_r_1ab\_ .node rect{rx:16px;ry:16px;}#chatgpt-mermaid-\_r_1ab\_ .mermaid-decision .label-container{fill:rgb(0, 14, 26);stroke:rgb(26, 62, 95);stroke-dasharray:2,2;}#chatgpt-mermaid-\_r_1ab\_ .edgePaths .flowchart-link{stroke:rgb(175, 175, 175);stroke-width:1px;stroke-linecap:round;stroke-linejoin:round;}#chatgpt-mermaid-\_r_1ab\_ .marker{fill:rgb(175, 175, 175);stroke:rgb(175, 175, 175);}#chatgpt-mermaid-\_r_1ab\_ :root{--mermaid-font-family:-apple-system-body,ui-sans-serif,-apple-system,system-ui,"Segoe UI",Helvetica,"Apple Color Emoji",Arial,sans-serif,"Segoe UI Emoji","Segoe UI Symbol";}DATA SOURCESFASTAPI BACKENDEXISTING DASHBOARD - REACTBACKEND SERVICESAGENT TOOL REGISTRYGEMINI INTELLIGENCESQL DatabaseGoogle SheetsRedis CacheAnalytics EngineDashboard State APISynchronization ServiceReport GeneratorAnalytics ToolsDashboard Control ToolsNavigation ToolsData Refresh ToolsReporting ToolsGemini API / Gemini LiveIntent Understanding andReasoningFunction CallingAssistant APIAuthentication / PermissionsConversation and ContextManagerAI Agent OrchestratorExisting DashboardConversational AssistantMicrophone / SpeakerDashboard ContextDashboard Action ControllerDynamic Chart RendererUser - Text or Voice

This architecture separates conversational intelligence, analytics, dashboard interaction and voice.

## **2. The assistant's capabilities**

I would divide its capabilities into five categories.

### **A. Conversational intelligence**

The assistant should understand natural language and maintain context.

Example:

**User:** Show me pending applications.

**Assistant:** There are 240 pending applications.

**User:** Which municipality has the most?

**Assistant:** Guntur has the highest pending count, with 85 applications.

**User:** Show me the top five.

**Assistant:** Here is the municipality-wise comparison.

The assistant should understand that "the most" and "the top five" refer to pending applications from the previous question.

### **B. Dashboard control**

The assistant should be able to control the existing dashboard.

| Function          | Example                            |
| ----------------- | ---------------------------------- |
| Change filters    | Filter municipality to Guntur      |
| Change date range | Show the last 30 days              |
| Change chart type | Convert this graph to a bar chart  |
| Navigate          | Open the department dashboard      |
| Drill down        | Show details for this municipality |
| Reset             | Clear all dashboard filters        |
| Refresh           | Fetch the latest data              |
| Expand            | Open this graph in full screen     |

This requires a dashboard action controller in React.

Gemini should request an action; your frontend should execute it.

### **C. Data analytics**

The assistant should have access to analytical functions.

- Totals and averages.
- Month-over-month comparisons.
- Municipality-wise comparisons.
- Department performance.
- Application processing time.
- Pending and rejected applications.
- SLA compliance.
- Historical trends.
- Anomaly detection.

### **D. Dynamic visualizations**

Users should be able to ask for additional charts.

For example:

- "Show me a line chart."
- "Compare these departments."
- "Display this as a pie chart."
- "Show the monthly trend for the previous six months."

The assistant retrieves the data and generates a validated chart specification. React renders it.

### **E. Voice conversation**

The assistant should support:

- Speech recognition.
- Natural spoken responses.
- Continuous conversations.
- Follow-up questions.
- Interruptions.
- Voice-triggered dashboard actions.

I recommend Gemini Live API for the natural voice experience.

## **3. The most important component: Agent Tool Registry**

This is where I would invest most of the architecture effort.

Instead of allowing Gemini to directly manipulate the application, give it a collection of approved tools.

I would organize them into these groups:

**1. Analytics tools**

```
get_metric()
query_analytics()
compare_metrics()
investigate_trend()
get_chart_data()
explain_metric()
```

**2. Dashboard control tools**

```
apply_filter()
change_date_range()
change_chart_type()
reset_filters()
select_dashboard()
drill_down()
```

**3. Navigation tools**

```
navigate_to_page()
open_dashboard()
open_record_details()
```

**4. Data management tools**

```
refresh_dashboard()
get_data_freshness()
get_sync_status()
```

**5. Reporting tools**

```
generate_report()
export_chart()
export_data()
```

### **How these tools should execute**

There is an important distinction between two types of tools.

**Backend tools**

These execute on FastAPI:

- Query database.
- Calculate metrics.
- Compare data.
- Investigate trends.
- Generate report data.
- Trigger synchronization.

**Frontend tools**

These execute inside React:

- Apply filters.
- Change chart type.
- Navigate to pages.
- Open graph details.
- Expand visualizations.
- Update dashboard state.

For frontend actions, Gemini should return an approved action instruction through the backend. The React application validates and executes it using its own state management.

This distinction prevents Gemini from needing direct access to the browser or application internals.

## **4. How an action-oriented conversation works**

Consider this example:

Show me pending applications for Guntur in the last 30 days.

**Assistant**

I'll apply the municipality and date filters and retrieve the pending applications.

Filters applied

Municipality: Guntur

Period: Last 30 days

# **85**

Pending applications · Illustrative value

Show the trend as a line chart.

**Assistant**

I've changed the visualization to a line chart, keeping the same filters.

Illustrative pending applications over four weeks.

714212835Week 1Week 2Week 3Week 4

Conceptual interaction · Not connected to actual dashboard data.

The actual sequence is:

Analytics EngineFastAPIGeminiReact DashboardUserAnalytics EngineFastAPIGeminiReact DashboardUser#chatgpt-mermaid-\_r_1c1\_{font-family:-apple-system-body,ui-sans-serif,-apple-system,system-ui,"Segoe UI",Helvetica,"Apple Color Emoji",Arial,sans-serif,"Segoe UI Emoji","Segoe UI Symbol";font-size:16px;fill:rgb(237, 237, 237);}@keyframes edge-animation-frame{from{stroke-dashoffset:0;}}@keyframes dash{to{stroke-dashoffset:0;}}#chatgpt-mermaid-\_r_1c1\_ .edge-animation-slow{stroke-dasharray:9,5!important;stroke-dashoffset:900;animation:dash 50s linear infinite;stroke-linecap:round;}#chatgpt-mermaid-\_r_1c1\_ .edge-animation-fast{stroke-dasharray:9,5!important;stroke-dashoffset:900;animation:dash 20s linear infinite;stroke-linecap:round;}#chatgpt-mermaid-\_r_1c1\_ .error-icon{fill:rgb(48, 48, 48);}#chatgpt-mermaid-\_r_1c1\_ .error-text{fill:rgb(237, 237, 237);stroke:rgb(237, 237, 237);}#chatgpt-mermaid-\_r_1c1\_ .edge-thickness-normal{stroke-width:1px;}#chatgpt-mermaid-\_r_1c1\_ .edge-thickness-thick{stroke-width:3.5px;}#chatgpt-mermaid-\_r_1c1\_ .edge-pattern-solid{stroke-dasharray:0;}#chatgpt-mermaid-\_r_1c1\_ .edge-thickness-invisible{stroke-width:0;fill:none;}#chatgpt-mermaid-\_r_1c1\_ .edge-pattern-dashed{stroke-dasharray:3;}#chatgpt-mermaid-\_r_1c1\_ .edge-pattern-dotted{stroke-dasharray:2;}#chatgpt-mermaid-\_r_1c1\_ .marker{fill:rgb(175, 175, 175);stroke:rgb(175, 175, 175);}#chatgpt-mermaid-\_r_1c1\_ .marker.cross{stroke:rgb(175, 175, 175);}#chatgpt-mermaid-\_r_1c1\_ svg{font-family:-apple-system-body,ui-sans-serif,-apple-system,system-ui,"Segoe UI",Helvetica,"Apple Color Emoji",Arial,sans-serif,"Segoe UI Emoji","Segoe UI Symbol";font-size:16px;}#chatgpt-mermaid-\_r_1c1\_ p{margin:0;}#chatgpt-mermaid-\_r_1c1\_ .actor{stroke:rgb(31, 78, 148);fill:rgb(9, 23, 44);stroke-width:1;}#chatgpt-mermaid-\_r_1c1\_ rect.actor.outer-path[data-look="neo"]{filter:drop-shadow( 1px 2px 2px rgba(185,185,185,1));}#chatgpt-mermaid-\_r_1c1\_ rect.note[data-look="neo"]{stroke:rgb(58, 132, 63);fill:rgb(48, 48, 48);filter:drop-shadow( 1px 2px 2px rgba(185,185,185,1));}#chatgpt-mermaid-\_r_1c1\_ text.actor>tspan{fill:rgb(237, 237, 237);stroke:none;}#chatgpt-mermaid-\_r_1c1\_ .actor-line{stroke:rgb(175, 175, 175);}#chatgpt-mermaid-\_r_1c1\_ .innerArc{stroke-width:1.5;stroke-dasharray:none;}#chatgpt-mermaid-\_r_1c1\_ .messageLine0{stroke-width:1.5;stroke-dasharray:none;stroke:rgb(154, 154, 154);}#chatgpt-mermaid-\_r_1c1\_ .messageLine1{stroke-width:1.5;stroke-dasharray:2,2;stroke:rgb(154, 154, 154);}#chatgpt-mermaid-\_r_1c1\_ [id$="-arrowhead"] path{fill:rgb(154, 154, 154);stroke:rgb(154, 154, 154);}#chatgpt-mermaid-\_r_1c1\_ .sequenceNumber{fill:rgb(0, 0, 0);}#chatgpt-mermaid-\_r_1c1\_ [id$="-sequencenumber"]{fill:rgb(154, 154, 154);}#chatgpt-mermaid-\_r_1c1\_ [id$="-crosshead"] path{fill:rgb(154, 154, 154);stroke:rgb(154, 154, 154);}#chatgpt-mermaid-\_r_1c1\_ .messageText{fill:rgb(237, 237, 237);stroke:none;}#chatgpt-mermaid-\_r_1c1\_ .labelBox{stroke:rgba(255, 255, 255, 0.15);fill:rgb(0, 0, 0);filter:none;}#chatgpt-mermaid-\_r_1c1\_ .labelText,#chatgpt-mermaid-\_r_1c1\_ .labelText>tspan{fill:rgb(237, 237, 237);stroke:none;}#chatgpt-mermaid-\_r_1c1\_ .loopText,#chatgpt-mermaid-\_r_1c1\_ .loopText>tspan{fill:rgb(237, 237, 237);stroke:none;}#chatgpt-mermaid-\_r_1c1\_ .sectionTitle,#chatgpt-mermaid-\_r_1c1\_ .sectionTitle>tspan{fill:rgb(237, 237, 237);stroke:none;}#chatgpt-mermaid-\_r_1c1\_ .loopLine{stroke-width:2px;stroke-dasharray:2,2;stroke:rgba(255, 255, 255, 0.15);fill:rgba(255, 255, 255, 0.15);}#chatgpt-mermaid-\_r_1c1\_ .note{stroke:rgb(58, 132, 63);fill:rgb(48, 48, 48);}#chatgpt-mermaid-\_r_1c1\_ .noteText,#chatgpt-mermaid-\_r_1c1\_ .noteText>tspan{fill:rgb(237, 237, 237);stroke:none;font-weight:normal;}#chatgpt-mermaid-\_r_1c1\_ .activation0{fill:rgb(48, 48, 48);stroke:hsl(0, 0%, 8.8235294118%);}#chatgpt-mermaid-\_r_1c1\_ .activation1{fill:rgb(48, 48, 48);stroke:hsl(0, 0%, 8.8235294118%);}#chatgpt-mermaid-\_r_1c1\_ .activation2{fill:rgb(48, 48, 48);stroke:hsl(0, 0%, 8.8235294118%);}#chatgpt-mermaid-\_r_1c1\_ .actorPopupMenu{position:absolute;}#chatgpt-mermaid-\_r_1c1\_ .actorPopupMenuPanel{position:absolute;fill:rgb(9, 23, 44);box-shadow:0px 8px 16px 0px rgba(0,0,0,0.2);filter:drop-shadow(3px 5px 2px rgb(0 0 0 / 0.4));}#chatgpt-mermaid-\_r_1c1\_ .actor-man circle,#chatgpt-mermaid-\_r_1c1\_ line{fill:rgb(9, 23, 44);stroke-width:2px;}#chatgpt-mermaid-\_r_1c1\_ g rect.rect{filter:drop-shadow( 1px 2px 2px rgba(185,185,185,1));stroke:rgb(31, 78, 148);}#chatgpt-mermaid-\_r_1c1\_ .node .neo-node{stroke:rgb(31, 78, 148);}#chatgpt-mermaid-\_r_1c1\_ [data-look="neo"].node rect,#chatgpt-mermaid-\_r_1c1\_ [data-look="neo"].cluster rect,#chatgpt-mermaid-\_r_1c1\_ [data-look="neo"].node polygon{stroke:url(#chatgpt-mermaid-\_r_1c1\_-gradient);filter:drop-shadow( 1px 2px 2px rgba(185,185,185,1));}#chatgpt-mermaid-\_r_1c1\_ [data-look="neo"].swimlane.cluster rect{filter:none;}#chatgpt-mermaid-\_r_1c1\_ [data-look="neo"].node path{stroke:url(#chatgpt-mermaid-\_r_1c1\_-gradient);stroke-width:1px;}#chatgpt-mermaid-\_r_1c1\_ [data-look="neo"].node .outer-path{filter:drop-shadow( 1px 2px 2px rgba(185,185,185,1));}#chatgpt-mermaid-\_r_1c1\_ [data-look="neo"].node .neo-line path{stroke:rgb(31, 78, 148);filter:none;}#chatgpt-mermaid-\_r_1c1\_ [data-look="neo"].node circle{stroke:url(#chatgpt-mermaid-\_r_1c1\_-gradient);filter:drop-shadow( 1px 2px 2px rgba(185,185,185,1));}#chatgpt-mermaid-\_r_1c1\_ [data-look="neo"].node circle .state-start{fill:#000000;}#chatgpt-mermaid-\_r_1c1\_ [data-look="neo"].icon-shape .icon{fill:url(#chatgpt-mermaid-\_r_1c1\_-gradient);filter:drop-shadow( 1px 2px 2px rgba(185,185,185,1));}#chatgpt-mermaid-\_r_1c1\_ [data-look="neo"].icon-shape .icon-neo path{stroke:url(#chatgpt-mermaid-\_r_1c1\_-gradient);filter:drop-shadow( 1px 2px 2px rgba(185,185,185,1));}#chatgpt-mermaid-\_r_1c1\_ :root{--mermaid-font-family:-apple-system-body,ui-sans-serif,-apple-system,system-ui,"Segoe UI",Helvetica,"Apple Color Emoji",Arial,sans-serif,"Segoe UI Emoji","Segoe UI Symbol";}Show pending applications for GunturQuestion + current dashboard contextRequest interpretationapply_filter + query_analyticsApproved filter actionApply Guntur filterFilter updated contextQuery pending applicationsVerified resultReturn resultNatural language responseResponse + metric cardDisplay updated dashboard

Notice that the dashboard itself changes, not just the chat response.

## **5. Action execution and approval system**

Not every user request should execute immediately.

I recommend dividing actions into three permission levels.

| Level | Action type              | Execution                                    |
| ----- | ------------------------ | -------------------------------------------- |
| 1     | Read-only                | Execute automatically                        |
| 2     | Dashboard modifications  | Execute automatically, with visible feedback |
| 3     | Data-changing operations | Ask for confirmation                         |

Examples:

- "Show pending applications" → automatic.
- "Apply Guntur filter" → automatic.
- "Change the graph to a bar chart" → automatic.
- "Refresh the dashboard" → automatic if permitted.
- "Delete these records" → confirmation and authorization required.
- "Submit an application" → explicit confirmation before execution.

\#chatgpt-mermaid-\_r_1ce\_{font-family:-apple-system-body,ui-sans-serif,-apple-system,system-ui,"Segoe UI",Helvetica,"Apple Color Emoji",Arial,sans-serif,"Segoe UI Emoji","Segoe UI Symbol";font-size:16px;fill:rgb(237, 237, 237);}@keyframes edge-animation-frame{from{stroke-dashoffset:0;}}@keyframes dash{to{stroke-dashoffset:0;}}#chatgpt-mermaid-\_r_1ce\_ .edge-animation-slow{stroke-dasharray:9,5!important;stroke-dashoffset:900;animation:dash 50s linear infinite;stroke-linecap:round;}#chatgpt-mermaid-\_r_1ce\_ .edge-animation-fast{stroke-dasharray:9,5!important;stroke-dashoffset:900;animation:dash 20s linear infinite;stroke-linecap:round;}#chatgpt-mermaid-\_r_1ce\_ .error-icon{fill:rgb(48, 48, 48);}#chatgpt-mermaid-\_r_1ce\_ .error-text{fill:rgb(237, 237, 237);stroke:rgb(237, 237, 237);}#chatgpt-mermaid-\_r_1ce\_ .edge-thickness-normal{stroke-width:1px;}#chatgpt-mermaid-\_r_1ce\_ .edge-thickness-thick{stroke-width:3.5px;}#chatgpt-mermaid-\_r_1ce\_ .edge-pattern-solid{stroke-dasharray:0;}#chatgpt-mermaid-\_r_1ce\_ .edge-thickness-invisible{stroke-width:0;fill:none;}#chatgpt-mermaid-\_r_1ce\_ .edge-pattern-dashed{stroke-dasharray:3;}#chatgpt-mermaid-\_r_1ce\_ .edge-pattern-dotted{stroke-dasharray:2;}#chatgpt-mermaid-\_r_1ce\_ .marker{fill:rgb(175, 175, 175);stroke:rgb(175, 175, 175);}#chatgpt-mermaid-\_r_1ce\_ .marker.cross{stroke:rgb(175, 175, 175);}#chatgpt-mermaid-\_r_1ce\_ svg{font-family:-apple-system-body,ui-sans-serif,-apple-system,system-ui,"Segoe UI",Helvetica,"Apple Color Emoji",Arial,sans-serif,"Segoe UI Emoji","Segoe UI Symbol";font-size:16px;}#chatgpt-mermaid-\_r_1ce\_ p{margin:0;}#chatgpt-mermaid-\_r_1ce\_ .label{font-family:-apple-system-body,ui-sans-serif,-apple-system,system-ui,"Segoe UI",Helvetica,"Apple Color Emoji",Arial,sans-serif,"Segoe UI Emoji","Segoe UI Symbol";color:rgb(237, 237, 237);}#chatgpt-mermaid-\_r_1ce\_ .cluster-label text{fill:rgb(237, 237, 237);}#chatgpt-mermaid-\_r_1ce\_ .cluster-label span{color:rgb(237, 237, 237);}#chatgpt-mermaid-\_r_1ce\_ .cluster-label span p{background-color:transparent;}#chatgpt-mermaid-\_r_1ce\_ .label text,#chatgpt-mermaid-\_r_1ce\_ span{fill:rgb(237, 237, 237);color:rgb(237, 237, 237);}#chatgpt-mermaid-\_r_1ce\_ .node rect,#chatgpt-mermaid-\_r_1ce\_ .node circle,#chatgpt-mermaid-\_r_1ce\_ .node ellipse,#chatgpt-mermaid-\_r_1ce\_ .node polygon,#chatgpt-mermaid-\_r_1ce\_ .node path{fill:rgb(9, 23, 44);stroke:rgb(31, 78, 148);stroke-width:1px;}#chatgpt-mermaid-\_r_1ce\_ .rough-node .label text,#chatgpt-mermaid-\_r_1ce\_ .node .label text,#chatgpt-mermaid-\_r_1ce\_ .image-shape .label,#chatgpt-mermaid-\_r_1ce\_ .icon-shape .label{text-anchor:middle;}#chatgpt-mermaid-\_r_1ce\_ .node .katex path{fill:#000;stroke:#000;stroke-width:1px;}#chatgpt-mermaid-\_r_1ce\_ .rough-node .label,#chatgpt-mermaid-\_r_1ce\_ .node .label,#chatgpt-mermaid-\_r_1ce\_ .image-shape .label,#chatgpt-mermaid-\_r_1ce\_ .icon-shape .label{text-align:center;}#chatgpt-mermaid-\_r_1ce\_ .node.clickable{cursor:pointer;}#chatgpt-mermaid-\_r_1ce\_ .root .anchor path{fill:rgb(175, 175, 175)!important;stroke-width:0;stroke:rgb(175, 175, 175);}#chatgpt-mermaid-\_r_1ce\_ .arrowheadPath{fill:rgb(175, 175, 175);}#chatgpt-mermaid-\_r_1ce\_ .edgePath .path{stroke:rgb(175, 175, 175);stroke-width:1px;}#chatgpt-mermaid-\_r_1ce\_ .flowchart-link{stroke:rgb(175, 175, 175);fill:none;}#chatgpt-mermaid-\_r_1ce\_ .edgeLabel{background-color:rgb(0, 0, 0);text-align:center;}#chatgpt-mermaid-\_r_1ce\_ .edgeLabel p{background-color:rgb(0, 0, 0);}#chatgpt-mermaid-\_r_1ce\_ .edgeLabel rect{opacity:0.5;background-color:rgb(0, 0, 0);fill:rgb(0, 0, 0);}#chatgpt-mermaid-\_r_1ce\_ .labelBkg{background-color:rgba(0, 0, 0, 0.5);}#chatgpt-mermaid-\_r_1ce\_ .cluster rect{fill:rgb(48, 48, 48);stroke:rgba(255, 255, 255, 0.15);stroke-width:1px;}#chatgpt-mermaid-\_r_1ce\_ .cluster text{fill:rgb(237, 237, 237);}#chatgpt-mermaid-\_r_1ce\_ .cluster span{color:rgb(237, 237, 237);}#chatgpt-mermaid-\_r_1ce\_ div.mermaidTooltip{position:absolute;text-align:center;max-width:200px;padding:2px;font-family:-apple-system-body,ui-sans-serif,-apple-system,system-ui,"Segoe UI",Helvetica,"Apple Color Emoji",Arial,sans-serif,"Segoe UI Emoji","Segoe UI Symbol";font-size:12px;background:rgb(48, 48, 48);border:1px solid rgba(255, 255, 255, 0.15);border-radius:2px;pointer-events:none;z-index:100;}#chatgpt-mermaid-\_r_1ce\_ .flowchartTitleText{text-anchor:middle;font-size:18px;fill:rgb(237, 237, 237);}#chatgpt-mermaid-\_r_1ce\_ rect.text{fill:none;stroke-width:0;}#chatgpt-mermaid-\_r_1ce\_ .icon-shape,#chatgpt-mermaid-\_r_1ce\_ .image-shape{background-color:rgb(0, 0, 0);text-align:center;}#chatgpt-mermaid-\_r_1ce\_ .icon-shape p,#chatgpt-mermaid-\_r_1ce\_ .image-shape p{background-color:rgb(0, 0, 0);padding:2px;}#chatgpt-mermaid-\_r_1ce\_ .icon-shape .label rect,#chatgpt-mermaid-\_r_1ce\_ .image-shape .label rect{opacity:0.5;background-color:rgb(0, 0, 0);fill:rgb(0, 0, 0);}#chatgpt-mermaid-\_r_1ce\_ .label-icon{display:inline-block;height:1em;overflow:visible;vertical-align:-0.125em;}#chatgpt-mermaid-\_r_1ce\_ .node .label-icon path{fill:currentColor;stroke:revert;stroke-width:revert;}#chatgpt-mermaid-\_r_1ce\_ .node .neo-node{stroke:rgb(31, 78, 148);}#chatgpt-mermaid-\_r_1ce\_ [data-look="neo"].node rect,#chatgpt-mermaid-\_r_1ce\_ [data-look="neo"].cluster rect,#chatgpt-mermaid-\_r_1ce\_ [data-look="neo"].node polygon{stroke:url(#chatgpt-mermaid-\_r_1ce\_-gradient);filter:drop-shadow( 1px 2px 2px rgba(185,185,185,1));}#chatgpt-mermaid-\_r_1ce\_ [data-look="neo"].swimlane.cluster rect{filter:none;}#chatgpt-mermaid-\_r_1ce\_ [data-look="neo"].node path{stroke:url(#chatgpt-mermaid-\_r_1ce\_-gradient);stroke-width:1px;}#chatgpt-mermaid-\_r_1ce\_ [data-look="neo"].node .outer-path{filter:drop-shadow( 1px 2px 2px rgba(185,185,185,1));}#chatgpt-mermaid-\_r_1ce\_ [data-look="neo"].node .neo-line path{stroke:rgb(31, 78, 148);filter:none;}#chatgpt-mermaid-\_r_1ce\_ [data-look="neo"].node circle{stroke:url(#chatgpt-mermaid-\_r_1ce\_-gradient);filter:drop-shadow( 1px 2px 2px rgba(185,185,185,1));}#chatgpt-mermaid-\_r_1ce\_ [data-look="neo"].node circle .state-start{fill:#000000;}#chatgpt-mermaid-\_r_1ce\_ [data-look="neo"].icon-shape .icon{fill:url(#chatgpt-mermaid-\_r_1ce\_-gradient);filter:drop-shadow( 1px 2px 2px rgba(185,185,185,1));}#chatgpt-mermaid-\_r_1ce\_ [data-look="neo"].icon-shape .icon-neo path{stroke:url(#chatgpt-mermaid-\_r_1ce\_-gradient);filter:drop-shadow( 1px 2px 2px rgba(185,185,185,1));}#chatgpt-mermaid-\_r_1ce\_ .node text{font-size:14px;font-weight:600;letter-spacing:normal;fill:rgb(153, 206, 255);}#chatgpt-mermaid-\_r_1ce\_ .edgeLabels text{font-size:13px;font-weight:600;letter-spacing:-0.08px;fill:rgb(153, 206, 255);}#chatgpt-mermaid-\_r_1ce\_ .node tspan[font-weight="normal"],#chatgpt-mermaid-\_r_1ce\_ .edgeLabels tspan[font-weight="normal"]{font-weight:600;}#chatgpt-mermaid-\_r_1ce\_ .edgeLabel .label rect{opacity:1;rx:13px;ry:13px;fill:rgb(0, 14, 26);stroke:rgb(26, 62, 95);stroke-width:1px;}#chatgpt-mermaid-\_r_1ce\_ .node rect,#chatgpt-mermaid-\_r_1ce\_ .node circle,#chatgpt-mermaid-\_r_1ce\_ .node ellipse,#chatgpt-mermaid-\_r_1ce\_ .node polygon,#chatgpt-mermaid-\_r_1ce\_ .node path{fill:rgb(0, 40, 77);stroke:rgba(255, 255, 255, 0.1);stroke-width:1px;}#chatgpt-mermaid-\_r_1ce\_ .node rect{rx:16px;ry:16px;}#chatgpt-mermaid-\_r_1ce\_ .mermaid-decision .label-container{fill:rgb(0, 14, 26);stroke:rgb(26, 62, 95);stroke-dasharray:2,2;}#chatgpt-mermaid-\_r_1ce\_ .edgePaths .flowchart-link{stroke:rgb(175, 175, 175);stroke-width:1px;stroke-linecap:round;stroke-linejoin:round;}#chatgpt-mermaid-\_r_1ce\_ .marker{fill:rgb(175, 175, 175);stroke:rgb(175, 175, 175);}#chatgpt-mermaid-\_r_1ce\_ :root{--mermaid-font-family:-apple-system-body,ui-sans-serif,-apple-system,system-ui,"Segoe UI",Helvetica,"Apple Color Emoji",Arial,sans-serif,"Segoe UI Emoji","Segoe UI Symbol";}Gemini requests an actionAction ValidatorAction classificationRead-only actionDashboard UI actionData-changing actionExecuteRequest user confirmationUser approves?Execute authorized actionCancel actionReturn execution result toGeminiAssistant explains resultYesNo

This is important because Gemini must never be treated as an authorization mechanism. Your backend must enforce permissions independently.

## **6. Voice architecture — making it talk back**

For your requirement, I would use the Gemini Live API for voice conversations.

[AI Text to Speech Generator for Voice Mockups | BudgetPixel AI](https://images.openai.com/static-rsc-4/iLN1gZGiEX7Cl2VZHmInqqM9vlmtEtzXIOKybwg7_wvcT-8HfivfJmsmhELJrfk2-ufsEwe1NLxGV31e-TFO1cncOLO_ivD1zsz5pBkruoFhgT6dSh-2rDOH2tuuMUrzjjYYI2gp9oyoqL3uErBCPS4iTNq1V7AUxZbw-tMGIHQ?purpose=inline)

[budgetpixel.com](https://budgetpixel.com/features/ai-text-to-speech-generator?utm_source=chatgpt.com)

The architecture would be:

\#chatgpt-mermaid-\_r_1co\_{font-family:-apple-system-body,ui-sans-serif,-apple-system,system-ui,"Segoe UI",Helvetica,"Apple Color Emoji",Arial,sans-serif,"Segoe UI Emoji","Segoe UI Symbol";font-size:16px;fill:rgb(237, 237, 237);}@keyframes edge-animation-frame{from{stroke-dashoffset:0;}}@keyframes dash{to{stroke-dashoffset:0;}}#chatgpt-mermaid-\_r_1co\_ .edge-animation-slow{stroke-dasharray:9,5!important;stroke-dashoffset:900;animation:dash 50s linear infinite;stroke-linecap:round;}#chatgpt-mermaid-\_r_1co\_ .edge-animation-fast{stroke-dasharray:9,5!important;stroke-dashoffset:900;animation:dash 20s linear infinite;stroke-linecap:round;}#chatgpt-mermaid-\_r_1co\_ .error-icon{fill:rgb(48, 48, 48);}#chatgpt-mermaid-\_r_1co\_ .error-text{fill:rgb(237, 237, 237);stroke:rgb(237, 237, 237);}#chatgpt-mermaid-\_r_1co\_ .edge-thickness-normal{stroke-width:1px;}#chatgpt-mermaid-\_r_1co\_ .edge-thickness-thick{stroke-width:3.5px;}#chatgpt-mermaid-\_r_1co\_ .edge-pattern-solid{stroke-dasharray:0;}#chatgpt-mermaid-\_r_1co\_ .edge-thickness-invisible{stroke-width:0;fill:none;}#chatgpt-mermaid-\_r_1co\_ .edge-pattern-dashed{stroke-dasharray:3;}#chatgpt-mermaid-\_r_1co\_ .edge-pattern-dotted{stroke-dasharray:2;}#chatgpt-mermaid-\_r_1co\_ .marker{fill:rgb(175, 175, 175);stroke:rgb(175, 175, 175);}#chatgpt-mermaid-\_r_1co\_ .marker.cross{stroke:rgb(175, 175, 175);}#chatgpt-mermaid-\_r_1co\_ svg{font-family:-apple-system-body,ui-sans-serif,-apple-system,system-ui,"Segoe UI",Helvetica,"Apple Color Emoji",Arial,sans-serif,"Segoe UI Emoji","Segoe UI Symbol";font-size:16px;}#chatgpt-mermaid-\_r_1co\_ p{margin:0;}#chatgpt-mermaid-\_r_1co\_ .label{font-family:-apple-system-body,ui-sans-serif,-apple-system,system-ui,"Segoe UI",Helvetica,"Apple Color Emoji",Arial,sans-serif,"Segoe UI Emoji","Segoe UI Symbol";color:rgb(237, 237, 237);}#chatgpt-mermaid-\_r_1co\_ .cluster-label text{fill:rgb(237, 237, 237);}#chatgpt-mermaid-\_r_1co\_ .cluster-label span{color:rgb(237, 237, 237);}#chatgpt-mermaid-\_r_1co\_ .cluster-label span p{background-color:transparent;}#chatgpt-mermaid-\_r_1co\_ .label text,#chatgpt-mermaid-\_r_1co\_ span{fill:rgb(237, 237, 237);color:rgb(237, 237, 237);}#chatgpt-mermaid-\_r_1co\_ .node rect,#chatgpt-mermaid-\_r_1co\_ .node circle,#chatgpt-mermaid-\_r_1co\_ .node ellipse,#chatgpt-mermaid-\_r_1co\_ .node polygon,#chatgpt-mermaid-\_r_1co\_ .node path{fill:rgb(9, 23, 44);stroke:rgb(31, 78, 148);stroke-width:1px;}#chatgpt-mermaid-\_r_1co\_ .rough-node .label text,#chatgpt-mermaid-\_r_1co\_ .node .label text,#chatgpt-mermaid-\_r_1co\_ .image-shape .label,#chatgpt-mermaid-\_r_1co\_ .icon-shape .label{text-anchor:middle;}#chatgpt-mermaid-\_r_1co\_ .node .katex path{fill:#000;stroke:#000;stroke-width:1px;}#chatgpt-mermaid-\_r_1co\_ .rough-node .label,#chatgpt-mermaid-\_r_1co\_ .node .label,#chatgpt-mermaid-\_r_1co\_ .image-shape .label,#chatgpt-mermaid-\_r_1co\_ .icon-shape .label{text-align:center;}#chatgpt-mermaid-\_r_1co\_ .node.clickable{cursor:pointer;}#chatgpt-mermaid-\_r_1co\_ .root .anchor path{fill:rgb(175, 175, 175)!important;stroke-width:0;stroke:rgb(175, 175, 175);}#chatgpt-mermaid-\_r_1co\_ .arrowheadPath{fill:rgb(175, 175, 175);}#chatgpt-mermaid-\_r_1co\_ .edgePath .path{stroke:rgb(175, 175, 175);stroke-width:1px;}#chatgpt-mermaid-\_r_1co\_ .flowchart-link{stroke:rgb(175, 175, 175);fill:none;}#chatgpt-mermaid-\_r_1co\_ .edgeLabel{background-color:rgb(0, 0, 0);text-align:center;}#chatgpt-mermaid-\_r_1co\_ .edgeLabel p{background-color:rgb(0, 0, 0);}#chatgpt-mermaid-\_r_1co\_ .edgeLabel rect{opacity:0.5;background-color:rgb(0, 0, 0);fill:rgb(0, 0, 0);}#chatgpt-mermaid-\_r_1co\_ .labelBkg{background-color:rgba(0, 0, 0, 0.5);}#chatgpt-mermaid-\_r_1co\_ .cluster rect{fill:rgb(48, 48, 48);stroke:rgba(255, 255, 255, 0.15);stroke-width:1px;}#chatgpt-mermaid-\_r_1co\_ .cluster text{fill:rgb(237, 237, 237);}#chatgpt-mermaid-\_r_1co\_ .cluster span{color:rgb(237, 237, 237);}#chatgpt-mermaid-\_r_1co\_ div.mermaidTooltip{position:absolute;text-align:center;max-width:200px;padding:2px;font-family:-apple-system-body,ui-sans-serif,-apple-system,system-ui,"Segoe UI",Helvetica,"Apple Color Emoji",Arial,sans-serif,"Segoe UI Emoji","Segoe UI Symbol";font-size:12px;background:rgb(48, 48, 48);border:1px solid rgba(255, 255, 255, 0.15);border-radius:2px;pointer-events:none;z-index:100;}#chatgpt-mermaid-\_r_1co\_ .flowchartTitleText{text-anchor:middle;font-size:18px;fill:rgb(237, 237, 237);}#chatgpt-mermaid-\_r_1co\_ rect.text{fill:none;stroke-width:0;}#chatgpt-mermaid-\_r_1co\_ .icon-shape,#chatgpt-mermaid-\_r_1co\_ .image-shape{background-color:rgb(0, 0, 0);text-align:center;}#chatgpt-mermaid-\_r_1co\_ .icon-shape p,#chatgpt-mermaid-\_r_1co\_ .image-shape p{background-color:rgb(0, 0, 0);padding:2px;}#chatgpt-mermaid-\_r_1co\_ .icon-shape .label rect,#chatgpt-mermaid-\_r_1co\_ .image-shape .label rect{opacity:0.5;background-color:rgb(0, 0, 0);fill:rgb(0, 0, 0);}#chatgpt-mermaid-\_r_1co\_ .label-icon{display:inline-block;height:1em;overflow:visible;vertical-align:-0.125em;}#chatgpt-mermaid-\_r_1co\_ .node .label-icon path{fill:currentColor;stroke:revert;stroke-width:revert;}#chatgpt-mermaid-\_r_1co\_ .node .neo-node{stroke:rgb(31, 78, 148);}#chatgpt-mermaid-\_r_1co\_ [data-look="neo"].node rect,#chatgpt-mermaid-\_r_1co\_ [data-look="neo"].cluster rect,#chatgpt-mermaid-\_r_1co\_ [data-look="neo"].node polygon{stroke:url(#chatgpt-mermaid-\_r_1co\_-gradient);filter:drop-shadow( 1px 2px 2px rgba(185,185,185,1));}#chatgpt-mermaid-\_r_1co\_ [data-look="neo"].swimlane.cluster rect{filter:none;}#chatgpt-mermaid-\_r_1co\_ [data-look="neo"].node path{stroke:url(#chatgpt-mermaid-\_r_1co\_-gradient);stroke-width:1px;}#chatgpt-mermaid-\_r_1co\_ [data-look="neo"].node .outer-path{filter:drop-shadow( 1px 2px 2px rgba(185,185,185,1));}#chatgpt-mermaid-\_r_1co\_ [data-look="neo"].node .neo-line path{stroke:rgb(31, 78, 148);filter:none;}#chatgpt-mermaid-\_r_1co\_ [data-look="neo"].node circle{stroke:url(#chatgpt-mermaid-\_r_1co\_-gradient);filter:drop-shadow( 1px 2px 2px rgba(185,185,185,1));}#chatgpt-mermaid-\_r_1co\_ [data-look="neo"].node circle .state-start{fill:#000000;}#chatgpt-mermaid-\_r_1co\_ [data-look="neo"].icon-shape .icon{fill:url(#chatgpt-mermaid-\_r_1co\_-gradient);filter:drop-shadow( 1px 2px 2px rgba(185,185,185,1));}#chatgpt-mermaid-\_r_1co\_ [data-look="neo"].icon-shape .icon-neo path{stroke:url(#chatgpt-mermaid-\_r_1co\_-gradient);filter:drop-shadow( 1px 2px 2px rgba(185,185,185,1));}#chatgpt-mermaid-\_r_1co\_ .node text{font-size:14px;font-weight:600;letter-spacing:normal;fill:rgb(153, 206, 255);}#chatgpt-mermaid-\_r_1co\_ .edgeLabels text{font-size:13px;font-weight:600;letter-spacing:-0.08px;fill:rgb(153, 206, 255);}#chatgpt-mermaid-\_r_1co\_ .node tspan[font-weight="normal"],#chatgpt-mermaid-\_r_1co\_ .edgeLabels tspan[font-weight="normal"]{font-weight:600;}#chatgpt-mermaid-\_r_1co\_ .edgeLabel .label rect{opacity:1;rx:13px;ry:13px;fill:rgb(0, 14, 26);stroke:rgb(26, 62, 95);stroke-width:1px;}#chatgpt-mermaid-\_r_1co\_ .node rect,#chatgpt-mermaid-\_r_1co\_ .node circle,#chatgpt-mermaid-\_r_1co\_ .node ellipse,#chatgpt-mermaid-\_r_1co\_ .node polygon,#chatgpt-mermaid-\_r_1co\_ .node path{fill:rgb(0, 40, 77);stroke:rgba(255, 255, 255, 0.1);stroke-width:1px;}#chatgpt-mermaid-\_r_1co\_ .node rect{rx:16px;ry:16px;}#chatgpt-mermaid-\_r_1co\_ .mermaid-decision .label-container{fill:rgb(0, 14, 26);stroke:rgb(26, 62, 95);stroke-dasharray:2,2;}#chatgpt-mermaid-\_r_1co\_ .edgePaths .flowchart-link{stroke:rgb(175, 175, 175);stroke-width:1px;stroke-linecap:round;stroke-linejoin:round;}#chatgpt-mermaid-\_r_1co\_ .marker{fill:rgb(175, 175, 175);stroke:rgb(175, 175, 175);}#chatgpt-mermaid-\_r_1co\_ :root{--mermaid-font-family:-apple-system-body,ui-sans-serif,-apple-system,system-ui,"Segoe UI",Helvetica,"Apple Color Emoji",Arial,sans-serif,"Segoe UI Emoji","Segoe UI Symbol";}User speaksBrowser MicrophoneGemini Live APIIntent UnderstandingFunction CallingFastAPI BackendTool Execution ResultGemini Generated AudioBrowser Audio OutputDashboard Action Controller

For this to work well:

- Use a persistent voice session.
- Stream microphone audio.
- Receive generated audio responses.
- Support interruptions.
- Allow tool calling during conversations.
- Return tool results to the model.
- Keep dashboard actions synchronized with the conversation.

Use secure, short-lived credentials for browser voice sessions rather than exposing your permanent Gemini API key.

Documentation:

- [Gemini Live API](https://ai.google.dev/gemini-api/docs/live?utm_source=chatgpt.com)
- [Live API function calling](https://ai.google.dev/gemini-api/docs/live-api/tools?utm_source=chatgpt.com)

For text interactions, use the regular Gemini API with function calling. Google's documentation describes the tool declaration, execution in your application and returning function results to Gemini.&#x20;

[image](https://www.google.com/s2/favicons?domain=https://ai.google.dev\&sz=32)

Google AI+1



**My recommendation:** Keep text and voice as two input/output interfaces to the same agent orchestration and analytics tools. Don't build two separate assistants.

## **7. Final technology stack**

| Component            | Recommended technology           |
| -------------------- | -------------------------------- |
| Existing dashboard   | React + TypeScript               |
| Assistant interface  | React                            |
| Backend              | Python + FastAPI                 |
| Text intelligence    | Gemini API                       |
| Voice intelligence   | Gemini Live API                  |
| Function calling     | Gemini Function Calling          |
| Analytics engine     | Python + SQLAlchemy              |
| Data validation      | Pydantic                         |
| Visualization        | Existing chart library / ECharts |
| SQL database         | Existing database                |
| Google Sheets        | Google Sheets API                |
| Cache                | Redis, optional                  |
| Background tasks     | APScheduler / Celery             |
| Communication        | REST + WebSockets                |
| Conversation storage | SQL database                     |

## **8. Suggested backend project structure**

```
backend/
│
├── app/
│   ├── main.py
│   │
│   ├── api/
│   │   ├── assistant.py
│   │   ├── analytics.py
│   │   ├── dashboard.py
│   │   └── voice.py
│   │
│   ├── agent/
│   │   ├── orchestrator.py
│   │   ├── gemini_client.py
│   │   ├── conversation_manager.py
│   │   ├── context_manager.py
│   │   ├── tool_registry.py
│   │   └── prompts.py
│   │
│   ├── tools/
│   │   ├── analytics_tools.py
│   │   ├── dashboard_tools.py
│   │   ├── navigation_tools.py
│   │   ├── refresh_tools.py
│   │   └── reporting_tools.py
│   │
│   ├── analytics/
│   │   ├── query_engine.py
│   │   ├── metrics.py
│   │   ├── comparisons.py
│   │   ├── investigations.py
│   │   └── chart_builder.py
│   │
│   ├── services/
│   │   ├── action_executor.py
│   │   ├── permission_service.py
│   │   ├── sync_service.py
│   │   └── cache_service.py
│   │
│   ├── integrations/
│   │   ├── google_sheets.py
│   │   └── database.py
│   │
│   └── models/
│       ├── conversation.py
│       ├── tool_call.py
│       └── response.py
│
└── requirements.txt
```

## **9. Development roadmap**

I would build it in this order:

1. **Build the conversational assistant**

   Integrate Gemini, chat interface, conversation history and dashboard context.
2. **Build the analytics tools**

   Connect the existing database and expose metrics, comparisons and trend investigations.
3. **Implement dashboard actions**

   Enable filter changes, navigation, chart changes, drill-downs and refresh operations.
4. **Implement dynamic visualizations**

   Allow Gemini to request chart data and render supplementary charts inside conversations.
5. **Implement voice**

   Integrate Gemini Live API, audio streaming and voice-triggered function calls.
6. **Security and production testing**

   Test permissions, incorrect tool calls, data accuracy, action confirmations and voice latency.

## **10. My final architectural recommendation**

I would finalize the project around this concept:

# **AI Dashboard Agent**

A conversational, voice-enabled, action-capable analytics assistant.

**Talk**

Natural conversations and follow-up questions.

**Understand**

Dashboard context and analytical reasoning.

**Analyze**

Metrics, comparisons and trends.

**Control**

Filters, charts, navigation and refresh.

**Speak**

Real-time voice conversations.

**Execute**

Approved actions through application tools.

**Core architecture**

React Dashboard → AI Agent Orchestrator → Gemini → Tool Registry → Analytics / Dashboard Actions → Response to User

One final recommendation: build this as a **reusable dashboard agent**, not an assistant hardcoded to one particular dashboard. Give it dashboard-specific metadata and approved tools at runtime. That will allow you to integrate the same assistant into multiple dashboards later.

The architecture should be finalized around this reusable agent, with the analytics and dashboard-control tools acting as its capabilities.