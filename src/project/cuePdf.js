(() => {
    'use strict';
    const pdf=window.AdamPdf,data=pdf.read('cue-pdf-data'),source=pdf.business(),get=name=>document.getElementById('cue-'+name);
    const text=value=>String(value??'').replace(/(\S{6})(?=\S)/gu,'$1\u200b');
    function instructions(cue,departments,checks){
        return cue.instructions.filter(i=>departments.some(d=>d.id===i.department)).map(i=>{
            const department=departments.find(d=>d.id===i.department);
            return (checks?'[  ] ':'')+department.name+': '+i.text+(i.responsible?'\nZuständig: '+i.responsible:'')+(i.notes?'\nHinweis: '+i.notes:'');
        }).join('\n\n');
    }
    function chunks(value){
        let remaining=String(value||''),parts=[];
        while(remaining.length){
            let end=Math.min(180,remaining.length),lines=0;
            for(let i=0;i<end;i++)if(remaining[i]==='\n'&&++lines===6){end=i+1;break;}
            if(end<remaining.length&&remaining[end-1]!=='\n'){const space=remaining.slice(0,end).lastIndexOf(' ');if(space>end/2)end=space+1;}
            parts.push(remaining.slice(0,end));remaining=remaining.slice(end);
        }
        return parts.length?parts:[''];
    }
    function build(){
        const title=get('export-title').value.trim()||'Technischer Regieplan',orientation=get('export-orientation').value,table=get('export-layout').value==='table',checks=get('export-checks').checked;
        const ids=[...get('export-departments').querySelectorAll('input:checked')].map(e=>e.value),departments=data.plan.departments.filter(d=>ids.includes(d.id));
        if(!departments.length)throw new Error('Mindestens ein Gewerk auswählen.');
        const content=[pdf.cover(source,title,data.project,true),{text:[data.eventDate?'Veranstaltung: '+pdf.date(data.eventDate):'',data.run?'Durchführung: '+data.run:'','Planstand '+data.plan.revision+' · Export '+data.date].filter(Boolean).join('\n'),style:'muted',margin:[0,0,0,8]}];
        // Readable column widths: repeat the cue context for each band instead of shrinking type.
        const bands=[];const bandSize=orientation==='portrait'?2:4;
        if(table)for(let i=0;i<departments.length;i+=bandSize)bands.push(departments.slice(i,i+bandSize));else bands.push(departments);
        bands.forEach((band,bandIndex)=>{
            if(table)content.push(pdf.heading(band.map(d=>d.name).join(' / '),bandIndex?{pageBreak:'before'}:{}));
            const labels=table?['Cue / Programmpunkt','Auslöser / Standby',...band.map(d=>d.name),'Bemerkungen']:['Cue / Programmpunkt','Auslöser / Standby','Technische Anweisungen','Bemerkungen'];
            const rows=[];
            for(const cue of data.plan.cues){
                const group=data.plan.groups.find(g=>g.id===cue.group);
                const context=[group?.title,cue.title].filter(Boolean).join('\n');
                const trigger=[cue.trigger,cue.standby?'Standby: '+cue.standby:''].filter(Boolean).join('\n');
                const cells=[context,trigger,...(table?band.map(d=>instructions(cue,[d],checks)):[instructions(cue,band,checks)]),cue.notes].map(chunks);
                const count=Math.max(...cells.map(c=>c.length));
                for(let part=0;part<count;part++)rows.push([
                    {text:text(cue.number+' · '+(cells[0][part]||(part?'(Fortsetzung)':''))),bold:true},
                    ...cells.slice(1).map(cell=>text(cell[part]||''))
                ]);
            }
            if(!rows.length)rows.push([{text:'Keine Cues geplant.',colSpan:labels.length},...labels.slice(1).map(()=>({}))]);
            // Bounded continuation rows repeat the cue number and stay together on the page.
            const widths=table?[orientation==='portrait'?85:110,orientation==='portrait'?85:110,...band.map(()=>'*'),orientation==='portrait'?65:85]:[orientation==='portrait'?100:145,orientation==='portrait'?105:145,'*',orientation==='portrait'?85:110];
            content.push(pdf.table(labels,widths,rows,{dontBreakRows:true}));
        });
        return pdf.definition({source,title:title+' – '+data.project,content,orientation,fontSize:9,margins:[28,34,28,40]});
    }
    get('export-generate').onclick=()=>{
        get('pdf-error').textContent='';get('pdf-status').textContent='PDF wird erstellt …';get('pdf-download').disabled=get('pdf-open').disabled=true;
        try{const definition=build();window.cuePdfDefinition=definition;pdf.downloadPage(definition,pdf.filename(get('export-title').value||'Regieplan',data.project),'cue-',false);}catch(e){get('pdf-status').textContent='';get('pdf-error').textContent=e.message;}
    };
})();
