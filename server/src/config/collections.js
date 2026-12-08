"use strict";
// একটি কনফিগই সব চালায়: সার্ভারের যাচাই, ডেটাবেসের কাঠামো এবং ক্লায়েন্টের ফর্ম/টেবিল।
// নতুন ফিল্ড যোগ করতে শুধু এখানে লিখলেই হয়।
// type: string | text | date | money | enum | boolean | number
const L = (bn, en) => ({ bn, en });

const collections = {
  documents: {
    attachments: true,
    label: L("অফিস ডকুমেন্ট", "Office Documents"),
    dateField: "docDate",
    search: ["refNo", "subject", "docType", "department", "reference"],
    fields: [
      {
        name: "docType",
        type: "enum",
        required: true,
        options: ["Office Order", "Notice", "Memo", "Letter", "Other Document"],
        label: L("ডকুমেন্টের ধরন", "Document Type"),
      },
      {
        name: "refNo",
        type: "string",
        label: L("মেমো / রেফারেন্স নম্বর", "Memo / Reference No"),
      },
      {
        name: "docDate",
        type: "date",
        required: true,
        label: L("তারিখ", "Date"),
      },
      {
        name: "subject",
        type: "string",
        required: true,
        label: L("বিষয়", "Subject"),
      },
      { name: "department", type: "string", label: L("বিভাগ", "Department") },
      { name: "reference", type: "string", label: L("রেফারেন্স", "Reference") },
      { name: "description", type: "text", label: L("বিবরণ", "Description") },
    ],
  },
  estimates: {
    attachments: true,
    label: L("Estimate", "Estimates"),
    dateField: "date",
    search: ["estimateNo", "projectName", "department"],
    fields: [
      {
        name: "estimateNo",
        type: "string",
        required: true,
        label: L("Estimate নম্বর", "Estimate No"),
      },
      { name: "date", type: "date", required: true, label: L("তারিখ", "Date") },
      {
        name: "projectName",
        type: "string",
        required: true,
        label: L("প্রকল্পের নাম", "Project Name"),
      },
      { name: "department", type: "string", label: L("বিভাগ", "Department") },
      { name: "amount", type: "money", label: L("টাকার পরিমাণ", "Amount") },
      { name: "remarks", type: "text", label: L("মন্তব্য", "Remarks") },
    ],
  },
  tenders: {
    attachments: true,
    label: L("Tender", "Tenders"),
    dateField: "date",
    search: [
      "tenderId",
      "tenderName",
      "organization",
      "status",
      "referenceNo",
      "location",
    ],
    fields: [
      {
        name: "tenderId",
        type: "string",
        required: true,
        label: L("Tender ID", "Tender ID"),
      },
      { name: "date", type: "date", required: true, label: L("তারিখ", "Date") },
      {
        name: "tenderName",
        type: "string",
        required: true,
        label: L("Tender-এর নাম", "Tender Name"),
      },
      {
        name: "organization",
        type: "string",
        label: L("প্রতিষ্ঠান", "Organization"),
      },
      { name: "amount", type: "money", label: L("টাকার পরিমাণ", "Amount") },
      {
        name: "status",
        type: "enum",
        options: [
          "Draft",
          "Published",
          "Submitted",
          "Won",
          "Lost",
          "Cancelled",
        ],
        label: L("অবস্থা", "Status"),
      },
      {
        name: "referenceNo",
        type: "string",
        label: L("Tender রেফারেন্স নম্বর", "Tender Reference No"),
      },
      { name: "location", type: "string", label: L("স্থান", "Location") },
    ],
  },
  budgets: {
    label: L("বাজেট", "Budget"),
    dateField: null,
    search: [
      "economicCode",
      "description",
      "institutionalCode",
      "operatingUnit",
      "fieldOfficeCode",
    ],
    fields: [
      {
        name: "institutionalCode",
        type: "string",
        label: L("প্রাতিষ্ঠানিক কোড", "Institutional Code"),
      },
      {
        name: "operatingUnit",
        type: "string",
        label: L("পরিচালন ইউনিট", "Operating Unit"),
      },
      {
        name: "fieldOfficeCode",
        type: "string",
        label: L("মাঠ অফিস কোড", "Field Office Code"),
      },
      {
        name: "economicCode",
        type: "string",
        required: true,
        label: L("অর্থনৈতিক কোড", "Economic Code"),
      },
      { name: "description", type: "string", label: L("বিবরণ", "Description") },
      // "অনুমোদিত" অংশ
      { name: "budget", type: "money", label: L("বাজেট", "Budget") },
      { name: "revised", type: "money", label: L("সংশোধিত", "Revised") },
      {
        name: "distribution",
        type: "money",
        label: L("বিতরণ", "Distribution"),
      },
      {
        name: "withdrawal",
        type: "money",
        label: L("প্রত্যাহার", "Withdrawal"),
      },
      // "অননুমোদিত" অংশ
      {
        name: "unapprovedDistribution",
        type: "money",
        label: L("বিতরণ (অননুমোদিত)", "Distribution (Unapproved)"),
      },
      {
        name: "unapprovedWithdrawal",
        type: "money",
        label: L("প্রত্যাহার (অননুমোদিত)", "Withdrawal (Unapproved)"),
      },
    ],
  },
  bills: {
    attachments: true,
    label: L("বিল", "Bills"),
    dateField: "billDate",
    search: ["billNo", "vendor", "economicCode", "description"],
    fields: [
      {
        name: "billNo",
        type: "string",
        required: true,
        label: L("বিল নম্বর", "Bill No"),
      },
      {
        name: "billDate",
        type: "date",
        required: true,
        label: L("বিলের তারিখ", "Bill Date"),
      },
      {
        name: "description",
        type: "string",
        label: L("বিবরণ", "Bill Description"),
      },
      {
        name: "vendor",
        type: "string",
        label: L("পক্ষ / বিক্রেতা", "Party / Vendor"),
      },
      {
        name: "economicCode",
        type: "string",
        required: true,
        ref: "budgets",
        label: L("অর্থনৈতিক কোড", "Economic Code"),
      },
      {
        name: "amount",
        type: "money",
        required: true,
        positive: true,
        label: L("বিলের পরিমাণ", "Bill Amount"),
      },
      { name: "remarks", type: "text", label: L("মন্তব্য", "Remarks") },
      {
        name: "cancelled",
        type: "boolean",
        hidden: true,
        label: L("বাতিল", "Cancelled"),
      },
    ],
  },
  payments: {
    label: L("পেমেন্ট", "Payments"),
    dateField: "paymentDate",
    search: ["billId", "method"],
    fields: [
      {
        name: "billId",
        type: "string",
        required: true,
        hidden: true,
        label: L("বিল", "Bill"),
      },
      {
        name: "amount",
        type: "money",
        required: true,
        positive: true,
        label: L("পরিশোধিত টাকা", "Paid Amount"),
      },
      {
        name: "paymentDate",
        type: "date",
        required: true,
        label: L("পেমেন্টের তারিখ", "Payment Date"),
      },
      {
        name: "method",
        type: "enum",
        options: ["Cash", "Cheque", "Bank", "MobileBanking", "Other"],
        label: L("পেমেন্ট পদ্ধতি", "Payment Method"),
      },
      { name: "remarks", type: "text", label: L("মন্তব্য", "Remarks") },
    ],
  },
  management: {
    attachments: true,
    label: L("ম্যানেজমেন্ট", "Management"),
    dateField: "disbursedDate",
    search: ["description", "type", "flow", "disbursedBy", "receivedBy"],
    fields: [
      {
        name: "srNo",
        type: "number",
        readOnly: true,
        label: L("ক্রম", "Sl. No."),
      },
      {
        name: "description",
        type: "string",
        required: true,
        label: L("বিবরণ", "Description"),
      },
      {
        name: "type",
        type: "enum",
        required: true,
        options: ["Amount", "Documents", "Others"],
        label: L("ধরন", "Type"),
      },
      {
        name: "flow",
        type: "enum",
        options: ["Income", "Expense"],
        showWhen: { type: "Amount" },
        label: L("আয় / ব্যয়", "Income / Expense"),
      },
      {
        name: "amount",
        type: "money",
        showWhen: { type: "Amount" },
        label: L("টাকার পরিমাণ", "Amount"),
      },
      {
        name: "disbursedBy",
        type: "string",
        label: L("প্রদানকারী", "Disbursed By"),
      },
      {
        name: "disbursedDate",
        type: "date",
        label: L("প্রদানের তারিখ", "Date (Disbursed)"),
      },
      {
        name: "receivedBy",
        type: "string",
        label: L("গ্রহণকারী", "Received By"),
      },
      {
        name: "receivedDate",
        type: "date",
        label: L("গ্রহণের তারিখ", "Date (Received)"),
      },
      {
        name: "task",
        type: "enum",
        options: ["Remaining", "Done"],
        label: L("কাজ / To-Do", "Tasks / To-Do"),
      },
      {
        name: "remarks",
        type: "text",
        inTable: true,
        label: L("মন্তব্য", "Remarks"),
      },
    ],
  },
};

module.exports = { collections };
